#!/usr/bin/env python3
"""
Recategorize existing cooked dishes into the fixed restaurant menu sections
(Samuel, 2026-12-16; plan: restaurant-categories-plan.md section 4.3).

Scope: items that are cooked food (items.is_cooked_food or category
"Restaurant & Cooked Food") stocked at a restaurant location
(business_locations.is_restaurant; where that column is not deployed yet, a
location that stocks cooked food, i.e. the #1224 backfill rule).

  dry-run  read-only. Writes a CSV: item id, name, location(s), current
           category/subcategory, proposed section, method, confidence, reason.
           Likely non-dishes (clothing, packaged grocery, alcohol, ...) are
           proposed as NOT_A_DISH_REVIEW for a separate cleanup and are never
           applied.
  apply    reads an (optionally edited) dry-run CSV and updates ONLY
           items.item_sub_category_id, and only where the current value still
           equals the CSV's current_sub_category_id. Writes a backup CSV and
           prints the rollback command. Never touches is_cooked_food, tax codes,
           prices or inventory.
  rollback restores item_sub_category_id from a backup CSV (only rows whose
           value is still the one apply wrote).

Environment: HASURA_DEV_ADMIN_SECRET / HASURA_PROD_ADMIN_SECRET (never printed).
Prod apply/rollback is refused unless --confirm-prod is passed (needs Samuel's OK).
AI (Bedrock amazon.nova-lite-v1:0, text only) classifies dishes no rule matched;
--no-ai turns it off (those rows then get Main Dishes, confidence low).

Usage:
  python3 recategorize.py dry-run --env dev --out /workspace/restaurant-recat
  python3 recategorize.py apply --env dev --csv <dry-run.csv> --out <dir>
  python3 recategorize.py rollback --env dev --backup <backup.csv>
"""
import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.request

ENVS = {
    "dev": ("https://hasura-dev.rendasua.com", "HASURA_DEV_ADMIN_SECRET"),
    "prod": ("https://hasura.rendasua.com", "HASURA_PROD_ADMIN_SECRET"),
}
FOOD_CATEGORY = "Restaurant & Cooked Food"
FALLBACK = "Local Dishes"
NOT_A_DISH = "NOT_A_DISH_REVIEW"
# Fixed cooked-dish sections (DB names), same list as apps/backend/src/food/restaurant-menu-sections.ts
SECTIONS = [
    "Breakfast", "Starters & Salads", "Main Dishes", "Grilled & BBQ", "Fast Food",
    "Sides", "Snacks", "Desserts & Pastries", "Drinks & Juices", FALLBACK,
]
SPECIFIC = set(SECTIONS) - {FALLBACK}

CSV_FIELDS = [
    "item_id", "name", "locations", "current_category", "current_sub_category_id",
    "current_subcategory", "is_cooked_food", "stripe_tax_code_id", "proposed_section",
    "method", "confidence", "reason",
]


def norm(text):
    text = unicodedata.normalize("NFD", text or "")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", text.lower()).strip()


# --- rules (EN/FR). First match wins. -------------------------------------
NOT_A_DISH_RULES = [
    (r"\b(chemise|boxers?|t-?shirt|pantalon|robe|kepi|chaussures?|sandales?|culottes?|chaussettes?|vetements?|clothing|shirt|jeans?)\b", "clothing"),
    (r"\b(savon|parfum|lotion|creme (de beaute|corporelle|visage)|cosmetique|shampo+ing|deodorant|maquillage)\b", "cosmetics"),
    (r"\b(jeux?|jouets?|toy|toys|chauffante|chargeur|telephone|ecouteurs?)\b", "non-food goods"),
    (r"\b(tomato paste|concentre de tomate|conserves?|milka|nutella|b-?ready|biscuits?|paquet|sachets?|28 ?%|farine|huile|sucre en poudre|lait en poudre|cubes? maggi)\b", "packaged grocery"),
    (r"\b(spirits|whisky|whiskey|vodka|rhum|liqueur|vin rouge|vin blanc|bieres?|beer|champagne)\b", "alcohol (keeps a shop category)"),
    (r"\b(pack cadeaux?|coffret|gift pack|carte cadeau)\b", "gift pack"),
]
SECTION_RULES = [
    ("Drinks & Juices", r"\b(jus|juice|bissap|smoothies?|folere|citronnade|limonade|cocktail sans alcool|milkshake|the glace|ice tea|cafe|coffee|boisson)\b"),
    ("Desserts & Pastries", r"\b(gateaux?|cakes?|cupcakes?|donuts?|doughnuts?|eclairs?|crepes?|tartes?|tartelettes?|patisseries?|desserts?|glaces?|ice cream|muffins?|cookies?|brownies?|cheesecake|tiramisu|mousse au chocolat|madeleines?|macarons?|flan|fondant|cookies?)\b"),
    ("Breakfast", r"\b(petit[- ]?dejeuner|breakfast|omelettes?|bouillie|pancakes?|brunch|oeufs? (brouilles|au plat)|croissants?|pain au chocolat)\b"),
    ("Grilled & BBQ", r"\b(brochettes?|grill\w*|braise?e?s?|bbq|barbecue|soya|suya|cotelettes?|cuisses? de poulet braise|poisson braise)\b"),
    ("Fast Food", r"\b(burgers?|hamburgers?|pizzas?|shawarmas?|sandwich(s|es)?|hot ?dogs?|tacos?|nuggets?|paninis?|wraps?|poulet frit|fried chicken|kebabs?)\b"),
    ("Starters & Salads", r"\b(salades?|salads?|soupes?|soups?|veloute|entrees?|starters?|avocats? garnis?)\b"),
    ("Snacks", r"\b(beignets?|puff ?puff|samossas?|samosas?|nems?|accras?|chips|pastels?|snacks?|popcorn|arachides grillees|cacahuetes)\b"),
    ("Sides", r"^(frites|fries|plantains? (frits|murs|mûrs)|alloco|miondo|batons? de manioc|riz blanc|riz nature|attieke|couscous nature|pommes? sautees|batons?)( \w+)?$"),
    ("Main Dishes", r"\b(ndole|eru|okok|koki|achu|taro|mbongo|poulet dg|poulet|poisson|boeuf|porc|chevre|mouton|agneau|sauce|plat|mafe|thieb|tchep|jollof|riz|attieke|couscous|griot|diri|legume|haricots?|pile|foufou|fufu|water ?fufu|okra|gombo|ragout|stew|curry|spaghetti|pates|lasagnes?|poulet yassa|yassa|kondre|sanga|nkui|mintumba|bobolo|nnam|kati kati|egusi|pepper ?soup|bouillon|repas|menu|cuisine)\b"),
]


def rule_classify(name, description):
    text = norm(name)
    full = norm((name or "") + " " + (description or ""))
    for pattern, why in NOT_A_DISH_RULES:
        if re.search(pattern, text):
            return NOT_A_DISH, "rule", "high", "looks like " + why + " (name)"
    for section, pattern in SECTION_RULES:
        if re.search(pattern, text):
            return section, "rule", "high", "name matches " + section
    for section, pattern in SECTION_RULES:
        if section == "Sides":
            continue
        if re.search(pattern, full):
            return section, "rule", "medium", "description matches " + section
    return None


def ai_classify(rows):
    """Bedrock text classification for the rows rules could not place. Returns {item_id: (section, confidence, reason)}."""
    if not rows:
        return {}
    import boto3  # noqa: WPS433 (optional dependency)

    client = boto3.client("bedrock-runtime", region_name=os.environ.get("BEDROCK_REGION", "us-east-1"))
    out = {}
    allowed = SECTIONS[:-1] + [FALLBACK, NOT_A_DISH]
    for start in range(0, len(rows), 25):
        batch = rows[start:start + 25]
        items = [{"id": r["item_id"], "name": r["name"], "description": (r.get("description") or "")[:240]} for r in batch]
        prompt = (
            "You sort restaurant menu items into menu sections. Allowed sections (use the exact text): "
            + ", ".join(allowed)
            + ". Use Main Dishes for full meals and traditional dishes. Use " + NOT_A_DISH
            + " for anything that is not a prepared dish or drink (clothing, packaged groceries, alcohol bottles, gift packs, toys). "
            + "Use " + FALLBACK + " only if nothing fits. Reply with JSON only: "
            + '{"results":[{"id":"...","section":"...","confidence":"high|medium|low","reason":"short"}]}.\nItems:\n'
            + json.dumps(items, ensure_ascii=False)
        )
        resp = client.converse(
            modelId=os.environ.get("BEDROCK_CHAT_MODEL", "amazon.nova-lite-v1:0"),
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            inferenceConfig={"maxTokens": 4000, "temperature": 0},
        )
        text = resp["output"]["message"]["content"][0]["text"]
        match = re.search(r"\{.*\}", text, re.S)
        try:
            parsed = json.loads(match.group(0)) if match else {}
        except json.JSONDecodeError:
            parsed = {}
        for res in parsed.get("results", []):
            section = res.get("section")
            if section not in allowed:
                continue
            conf = res.get("confidence") if res.get("confidence") in ("high", "medium", "low") else "low"
            out[str(res.get("id"))] = (section, conf, (res.get("reason") or "")[:160])
    return out


# --- Hasura -----------------------------------------------------------------
class Hasura:
    def __init__(self, env):
        self.url, secret_name = ENVS[env]
        self.secret = os.environ.get(secret_name)
        if not self.secret:
            sys.exit(secret_name + " is not set")

    def _post(self, path, body):
        req = urllib.request.Request(
            self.url + path,
            data=json.dumps(body).encode(),
            headers={"x-hasura-admin-secret": self.secret, "content-type": "application/json"},
            method="POST",
        )
        try:
            return json.loads(urllib.request.urlopen(req, timeout=120).read().decode())
        except urllib.error.HTTPError as err:
            msg = err.read().decode().replace(self.secret, "***")[:2000]
            sys.exit("Hasura HTTP %s: %s" % (err.code, msg))

    def sql(self, sql):
        data = self._post("/v2/query", {"type": "run_sql", "args": {"source": "Rendasua", "sql": sql, "read_only": True}})
        rows = data.get("result") or []
        if not rows:
            return []
        head = rows[0]
        return [dict(zip(head, r)) for r in rows[1:]]

    def gql(self, query, variables):
        data = self._post("/v1/graphql", {"query": query, "variables": variables})
        if data.get("errors"):
            sys.exit("GraphQL error: " + json.dumps(data["errors"])[:2000])
        return data["data"]


def lit(value):
    return "'" + str(value).replace("'", "''") + "'"


def load_scope(hasura):
    has_col = hasura.sql(
        "select 1 as ok from information_schema.columns where table_schema='public' "
        "and table_name='business_locations' and column_name='is_restaurant'"
    )
    cooked = "(i.is_cooked_food = true or c.name = " + lit(FOOD_CATEGORY) + ")"
    if has_col:
        restaurant = "bl.is_restaurant = true"
        rule = "business_locations.is_restaurant"
    else:
        restaurant = (
            "exists (select 1 from business_inventory bi2 join items i2 on i2.id = bi2.item_id "
            "join item_sub_categories s2 on s2.id = i2.item_sub_category_id join item_categories c2 on c2.id = s2.item_category_id "
            "where bi2.business_location_id = bl.id and (i2.is_cooked_food = true or c2.name = " + lit(FOOD_CATEGORY) + "))"
        )
        rule = "#1224 backfill rule (location stocks cooked food); is_restaurant not deployed"
    sql = (
        "select i.id as item_id, i.name, coalesce(i.description,'') as description, i.is_cooked_food, "
        "i.stripe_tax_code_id, s.id as sub_id, s.name as sub_name, c.name as cat_name, "
        "string_agg(distinct bl.name || ' [' || bl.id || ']', '; ') as locations "
        "from items i join item_sub_categories s on s.id = i.item_sub_category_id "
        "join item_categories c on c.id = s.item_category_id "
        "join business_inventory bi on bi.item_id = i.id "
        "join business_locations bl on bl.id = bi.business_location_id "
        "where " + cooked + " and " + restaurant + " "
        "group by i.id, i.name, i.description, i.is_cooked_food, i.stripe_tax_code_id, s.id, s.name, c.name "
        "order by i.name, i.id"
    )
    return hasura.sql(sql), rule


def propose(rows, use_ai):
    proposals = {}
    pending = []
    for r in rows:
        current = r["sub_name"]
        in_food = r["cat_name"] == FOOD_CATEGORY
        hit = rule_classify(r["name"], r["description"])
        if hit and hit[0] == NOT_A_DISH:
            proposals[r["item_id"]] = hit
            continue
        if not in_food:
            proposals[r["item_id"]] = (NOT_A_DISH, "rule", "medium",
                                       "flagged cooked but filed under '%s' > '%s'; review the flag/category" % (r["cat_name"], current))
            continue
        if current in SPECIFIC:
            # A specific section the seller (or a newer app) already chose is kept.
            proposals[r["item_id"]] = (current, "keep", "high", "already in a fixed section")
            continue
        if hit:
            proposals[r["item_id"]] = hit
            continue
        pending.append({"item_id": r["item_id"], "name": r["name"], "description": r["description"]})
    ai = {}
    if use_ai and pending:
        try:
            ai = ai_classify(pending)
        except Exception as err:  # keep the dry run going without AI
            print("AI classification failed (%s); falling back to Main Dishes/low" % type(err).__name__)
    for p in pending:
        if p["item_id"] in ai:
            section, conf, reason = ai[p["item_id"]]
            proposals[p["item_id"]] = (section, "ai", conf, reason)
        else:
            proposals[p["item_id"]] = ("Main Dishes", "default", "low", "no rule matched; default for a cooked dish")
    return proposals


def cmd_dry_run(args):
    hasura = Hasura(args.env)
    rows, rule = load_scope(hasura)
    proposals = propose(rows, not args.no_ai)
    os.makedirs(args.out, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    path = os.path.join(args.out, "recat-dry-run-%s-%s.csv" % (args.env, stamp))
    counts = {}
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=CSV_FIELDS)
        w.writeheader()
        for r in rows:
            section, method, conf, reason = proposals[r["item_id"]]
            counts[section] = counts.get(section, 0) + 1
            w.writerow({
                "item_id": r["item_id"], "name": r["name"], "locations": r["locations"],
                "current_category": r["cat_name"], "current_sub_category_id": r["sub_id"],
                "current_subcategory": r["sub_name"], "is_cooked_food": r["is_cooked_food"],
                "stripe_tax_code_id": r["stripe_tax_code_id"] or "", "proposed_section": section,
                "method": method, "confidence": conf, "reason": reason,
            })
    changes = sum(1 for r in rows if proposals[r["item_id"]][0] not in (r["sub_name"], NOT_A_DISH))
    print(json.dumps({"env": args.env, "scope_rule": rule, "items": len(rows), "would_change": changes,
                      "by_proposed_section": dict(sorted(counts.items(), key=lambda kv: -kv[1])), "csv": path}, indent=2))


def section_ids(hasura):
    data = hasura.gql(
        "query($cat: String!) { item_sub_categories(where: {item_category: {name: {_eq: $cat}}}) { id name } }",
        {"cat": FOOD_CATEGORY},
    )
    ids = {}
    for row in data["item_sub_categories"]:
        ids.setdefault(row["name"], row["id"])
    return ids


def guard_prod(args):
    if args.env == "prod" and not args.confirm_prod:
        sys.exit("Refusing to write to prod without --confirm-prod (needs Samuel's OK).")


UPDATE = (
    "mutation($id: uuid!, $old: Int!, $new: Int!) { update_items(where: {id: {_eq: $id}, "
    "item_sub_category_id: {_eq: $old}}, _set: {item_sub_category_id: $new}) { affected_rows } }"
)


def cmd_apply(args):
    guard_prod(args)
    hasura = Hasura(args.env)
    ids = section_ids(hasura)
    missing = [s for s in SECTIONS if s not in ids]
    if missing:
        sys.exit("Missing cooked-food subcategories (deploy migration 20261216130000 first): " + ", ".join(missing))
    os.makedirs(args.out, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(args.out, "recat-backup-%s-%s.csv" % (args.env, stamp))
    counts, skipped = {}, {"not_a_dish": 0, "unchanged": 0, "stale": 0, "unknown_section": 0}
    with open(args.csv, newline="", encoding="utf-8") as fh, open(backup, "w", newline="", encoding="utf-8") as bh:
        bw = csv.DictWriter(bh, fieldnames=["item_id", "name", "old_sub_category_id", "new_sub_category_id", "new_section"])
        bw.writeheader()
        for row in csv.DictReader(fh):
            section = (row.get("proposed_section") or "").strip()
            if section == NOT_A_DISH:
                skipped["not_a_dish"] += 1
                continue
            if section not in ids:
                skipped["unknown_section"] += 1
                continue
            old, new = int(row["current_sub_category_id"]), int(ids[section])
            if old == new:
                skipped["unchanged"] += 1
                continue
            res = hasura.gql(UPDATE, {"id": row["item_id"], "old": old, "new": new})
            if res["update_items"]["affected_rows"] != 1:
                skipped["stale"] += 1
                continue
            bw.writerow({"item_id": row["item_id"], "name": row["name"], "old_sub_category_id": old,
                         "new_sub_category_id": new, "new_section": section})
            bh.flush()
            counts[section] = counts.get(section, 0) + 1
    rollback = "python3 %s rollback --env %s --backup %s" % (os.path.abspath(__file__), args.env, backup)
    print(json.dumps({"env": args.env, "updated_by_section": counts, "updated": sum(counts.values()),
                      "skipped": skipped, "backup": backup, "rollback": rollback}, indent=2))


def cmd_rollback(args):
    guard_prod(args)
    hasura = Hasura(args.env)
    restored, stale = 0, 0
    with open(args.backup, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            res = hasura.gql(UPDATE, {"id": row["item_id"], "old": int(row["new_sub_category_id"]),
                                      "new": int(row["old_sub_category_id"])})
            if res["update_items"]["affected_rows"] == 1:
                restored += 1
            else:
                stale += 1
    print(json.dumps({"env": args.env, "restored": restored, "skipped_changed_since": stale}))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("dry-run")
    d.add_argument("--env", choices=ENVS, required=True)
    d.add_argument("--out", default="/workspace/restaurant-recat")
    d.add_argument("--no-ai", action="store_true")
    a = sub.add_parser("apply")
    a.add_argument("--env", choices=ENVS, required=True)
    a.add_argument("--csv", required=True)
    a.add_argument("--out", default="/workspace/restaurant-recat")
    a.add_argument("--confirm-prod", action="store_true")
    r = sub.add_parser("rollback")
    r.add_argument("--env", choices=ENVS, required=True)
    r.add_argument("--backup", required=True)
    r.add_argument("--confirm-prod", action="store_true")
    args = parser.parse_args()
    {"dry-run": cmd_dry_run, "apply": cmd_apply, "rollback": cmd_rollback}[args.cmd](args)


if __name__ == "__main__":
    main()
