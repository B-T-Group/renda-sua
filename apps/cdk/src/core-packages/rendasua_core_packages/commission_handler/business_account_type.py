"""
Business Account Type & Commission Defaults — single source of truth for default
item and restaurant commission rates (mirrors apps/backend/src/commissions/business-account-type.ts).

Selectable tiers (PREMIUM / ELITE) are retired: every business starts as STANDARD.
Default configurable rates (flat markup on business price, all fulfillment types):
  - Non-restaurant items: 12 % in Canada (CA) / default; 7 % in Africa markets
    (CM, GA, TG, BJ, CI, CG, CD).
  - Restaurant locations (all items sold by a restaurant): 5 % everywhere.
"""

from typing import Optional

STANDARD = "STANDARD"
PREMIUM = "PREMIUM"
ELITE = "ELITE"

BUSINESS_ACCOUNT_TYPES = (STANDARD, PREMIUM, ELITE)

ITEM_COMMISSION_CONFIG_KEY = "item_commission_percentage"
RESTAURANT_COMMISSION_CONFIG_KEY = "restaurant_commission_percentage"

DEFAULT_ITEM_COMMISSION_PERCENT = 12.0
AFRICA_ITEM_COMMISSION_PERCENT = 7.0
DEFAULT_RESTAURANT_COMMISSION_PERCENT = 5.0

AFRICA_COMMISSION_COUNTRIES = {"CM", "GA", "TG", "BJ", "CI", "CG", "CD"}


def _normalize_country(country_code: Optional[str] = None) -> Optional[str]:
    if not country_code:
        return None
    raw = country_code.strip().upper()
    if len(raw) == 2:
        return raw
    aliases = {
        "CAMEROON": "CM",
        "GABON": "GA",
        "TOGO": "TG",
        "BENIN": "BJ",
        "COTE D'IVOIRE": "CI",
        "COTE D'IVOIRE (IVORY COAST)": "CI",
        "IVORY COAST": "CI",
        "CONGO": "CG",
        "REPUBLIC OF THE CONGO": "CG",
        "REPUBLIC OF CONGO": "CG",
        "CONGO-BRAZZAVILLE": "CG",
        "DEMOCRATIC REPUBLIC OF THE CONGO": "CD",
        "DEMOCRATIC REPUBLIC OF CONGO": "CD",
        "DR CONGO": "CD",
        "DRC": "CD",
        "RDC": "CD",
        "RDC CONGO": "CD",
        "CANADA": "CA",
    }
    return aliases.get(raw, raw)


def get_default_item_commission_percent(country_code: Optional[str] = None) -> float:
    code = _normalize_country(country_code)
    if code and code in AFRICA_COMMISSION_COUNTRIES:
        return AFRICA_ITEM_COMMISSION_PERCENT
    return DEFAULT_ITEM_COMMISSION_PERCENT


def get_commission_map_for_country(country_code: Optional[str] = None) -> dict:
    rate = get_default_item_commission_percent(country_code)
    return {
        STANDARD: rate,
        PREMIUM: rate,
        ELITE: rate,
    }


def get_commission_for_business_account_type(
    account_type: Optional[str] = None,
    country_code: Optional[str] = None,
    is_restaurant: bool = False,
) -> float:
    """
    Returns the default commission percentage for a location's restaurant flag and country.
    Account tier no longer affects commission.
    """
    if is_restaurant:
        return DEFAULT_RESTAURANT_COMMISSION_PERCENT
    return get_default_item_commission_percent(country_code)
