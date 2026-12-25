import { getKnowledgeSection } from './knowledge';
import { guestAsksForPersonalData, staticKnowledgeTopic } from './assistant-intents';

describe('assistant intents', () => {
  it('treats account questions as personal and shopping questions as public', () => {
    expect(guestAsksForPersonalData('What are my recent orders?')).toBe(true);
    expect(guestAsksForPersonalData('Quels sont mes crédits ?')).toBe(true);
    expect(guestAsksForPersonalData('What can I buy or rent?')).toBe(false);
    expect(guestAsksForPersonalData('What does Rendasua offer?')).toBe(false);
    expect(guestAsksForPersonalData('How do store credits work?')).toBe(false);
    expect(guestAsksForPersonalData('What store credits do I have?')).toBe(true);
    expect(guestAsksForPersonalData('my store credits')).toBe(true);
  });

  it('does not treat a blank question or a public wallet explanation as personal', () => {
    expect(guestAsksForPersonalData('   ')).toBe(false);
    expect(guestAsksForPersonalData('How do wallets work?')).toBe(false);
    expect(guestAsksForPersonalData('my wallet')).toBe(true);
    expect(guestAsksForPersonalData('mes livraisons')).toBe(true);
  });

  it('routes offer and contact questions to static knowledge', () => {
    expect(staticKnowledgeTopic('What does Rendasua offer?')).toBe('what_we_offer');
    expect(staticKnowledgeTopic('How can I contact you?')).toBe('support_contact');
    expect(staticKnowledgeTopic('Do you support payment at delivery?')).toBeNull();
  });

  it.each([
    'Quelle est votre commission ?',
    'How much do you take after the first 15 sales?',
    'How much do you charge?',
    'Je veux devenir un restaurant',
    'Je veux devenir marchand',
    'Y a-t-il des frais mensuels ?',
    'Comment se désabonner ?',
    "Qu'est-ce que je gagne ?",
    'Qu’est-ce que vous y gagnez ?',
    'Quel est votre pourcentage ?',
    'I want to join as a seller',
    'Can I sign up my restaurant?',
    'les 15 premieres ventes',
    'How can I contact you about your commission?',
  ])('routes seller question %s to seller_faq', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('seller_faq');
  });

  it.each([
    'How do I register?',
    'How can I sign up?',
    'Download the app',
    "Comment m'inscrire ?",
    'Comment m’inscrire ?',
    'Comment s’inscrire ?',
    'Créer un compte',
  ])('routes registration question %s to registration', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('registration');
  });

  it.each([
    'How do I become a delivery agent?',
    'Je veux devenir un agent',
    'What is the agent referral network?',
    'What are the advantages of being an agent?',
    'Why become a delivery agent?',
    'Quels sont les avantages d’être agent ?',
  ])('routes agent question %s to agent_faq', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('agent_faq');
  });

  it.each([
    'How do exports work?',
    'What is the proforma for export orders?',
    'Mes commandes export',
  ])('routes export question %s to exports', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('exports');
  });

  it.each([
    'How does renting work?',
    'What is renting?',
    'Comment louer ?',
    'Comment ça marche la location ?',
  ])('routes rental process question %s to rentals', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('rentals');
  });

  it.each([
    'How does shopping work?',
    'How can I order food?',
    'Shop vs Food',
    "Comment ça marche l'achat ?",
  ])('routes shopping/food process question %s to shopping_food', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('shopping_food');
  });

  it.each([
    'What services do you offer?',
    'Quels services proposez-vous ?',
  ])('routes services question %s to services_overview', (text) => {
    expect(staticKnowledgeTopic(text)).toBe('services_overview');
  });

  it.each([
    ['What does Rendasua offer?', 'what_we_offer'],
    ['How can I contact you?', 'support_contact'],
    ['Do you support payment at delivery?', null],
    ['When is my order arriving?', null],
    ['', null],
  ] as const)('keeps %s off the seller faq', (text, topic) => {
    expect(staticKnowledgeTopic(text)).toBe(topic);
  });

  it('returns the seller faq money facts in English and French', () => {
    const en = getKnowledgeSection({ topic: 'seller_faq', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'seller_faq', locale: 'fr' });
    expect(en).toMatch(/no monthly fee/);
    expect(en).toMatch(/Cameroon, Gabon/);
    expect(en).toMatch(/7% in Africa markets.*12% in Canada.*5% everywhere/);
    expect(en).toMatch(/not taken out of the 7%/);
    expect(en).toMatch(/paid when the courier picks up the order/);
    expect(en).toMatch(/paid when the customer confirms collection/);
    expect(en).toMatch(/Mobile Money/);
    expect(fr).toMatch(/pas de frais mensuels/);
    expect(fr).toMatch(/Cameroun, Gabon/);
    expect(fr).toMatch(/7 % en Afrique.*12 % au Canada.*5 % partout/);
    expect(fr).toMatch(/ne sont pas déduits des 7 %/);
    expect(fr).toMatch(/payé dès que le livreur récupère/);
    expect(fr).toMatch(/payé dès que le client confirme le retrait/);
    expect(fr).not.toEqual(en);
  });

  it('tells sellers customers can order before the payout number is confirmed', () => {
    const en = getKnowledgeSection({ topic: 'seller_faq', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'seller_faq', locale: 'fr' });
    expect(en).toMatch(/Customers can order before that number is confirmed/);
    expect(en).toMatch(/before you can accept the order/);
    expect(fr).toMatch(
      /Les clients peuvent commander avant que ce numéro soit confirmé/
    );
    expect(fr).toMatch(/avant d'accepter la commande/);
  });

  it('tells sellers free tokens cannot be gifted and late codes last 30 days', () => {
    const en = getKnowledgeSection({ topic: 'seller_faq', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'seller_faq', locale: 'fr' });
    expect(en).toMatch(/20 free image AI tokens/);
    expect(en).toMatch(/those free tokens cannot be gifted/);
    expect(en).toMatch(/within 30 days of signup/);
    expect(fr).toMatch(/20 jetons IA image gratuits/);
    expect(fr).toMatch(/ces jetons gratuits ne peuvent pas être offerts/);
    expect(fr).toMatch(/dans les 30 jours suivant l'inscription/);
    expect(fr).not.toEqual(en);
  });

  it('keeps the seller office address aligned in English and French', () => {
    const en = getKnowledgeSection({ topic: 'company_locations', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'company_locations', locale: 'fr' });
    expect(en).toMatch(/facing Caisse des Dépôts et Consignations, 2nd floor, Bastos/);
    expect(fr).toMatch(/face à la Caisse des Dépôts et Consignations, 2e étage, Bastos/);
    expect(en).toMatch(/Sellers are welcome at the Yaoundé and Douala offices/);
    expect(fr).toMatch(/bureaux de Yaoundé et de Douala/);
  });

  it('keeps RDC export-only and distinct from Congo-Brazzaville', () => {
    const en = getKnowledgeSection({ topic: 'markets', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'markets', locale: 'fr' });
    expect(en).toMatch(/Democratic Republic of the Congo \(RDC, CD\)/);
    expect(en).toMatch(/export interest only/);
    expect(en).toMatch(/Local shopping, delivery, pickup, and local payment are not available/);
    expect(en).toMatch(/not the Republic of the Congo \(Congo-Brazzaville, CG\)/);
    expect(en).toMatch(/Côte d'Ivoire \(CI\)/);
    expect(fr).toMatch(/République démocratique du Congo \(RDC, CD\)/);
    expect(fr).toMatch(/uniquement pour cet intérêt à l'export/);
    expect(fr).toMatch(/n'est pas la République du Congo \(Congo-Brazzaville, CG\)/);
    expect(fr).toMatch(/Côte d'Ivoire \(CI\)/);
    expect(fr).not.toEqual(en);
  });

  it('tells CD shoppers there is no local payment, and does not say that for CG', () => {
    const en = getKnowledgeSection({ topic: 'payments', locale: 'en', country: 'CD' });
    const fr = getKnowledgeSection({ topic: 'payments', locale: 'fr', country: 'cd' });
    const cg = getKnowledgeSection({ topic: 'payments', locale: 'en', country: 'CG' });
    expect(en).toMatch(/no local payment/);
    expect(en).toMatch(/not Congo-Brazzaville/);
    expect(en).not.toMatch(/MTN Mobile Money and Orange Money/);
    expect(fr).toMatch(/pas de paiement local/);
    expect(fr).toMatch(/Ce n'est pas le Congo-Brazzaville/);
    expect(fr).not.toEqual(en);
    expect(cg).not.toMatch(/no local payment/);
    expect(cg).not.toMatch(/Democratic Republic of the Congo/);
  });

  it('says delivery is not available in the DRC', () => {
    const en = getKnowledgeSection({ topic: 'delivery', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'delivery', locale: 'fr' });
    expect(en).toMatch(
      /Delivery is not available in the Democratic Republic of the Congo \(RDC, CD\)/
    );
    expect(en).toMatch(/export interest only/);
    expect(fr).toMatch(
      /La livraison n'est pas disponible en République démocratique du Congo \(RDC, CD\)/
    );
    expect(fr).toMatch(/intérêt à l'export/);
  });

  it('returns what we offer in English and French', () => {
    const en = getKnowledgeSection({ topic: 'what_we_offer', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'what_we_offer', locale: 'fr' });
    expect(en).toMatch(/super app/i);
    expect(en).toMatch(/client/i);
    expect(en).toMatch(/rentals topic/);
    expect(en).toMatch(/shopping_food topic/);
    expect(fr).toMatch(/super-app/i);
    expect(fr).toMatch(/sujet rentals/);
    expect(fr).not.toEqual(en);
  });

  it('returns rentals process playbook in English and French', () => {
    const en = getKnowledgeSection({ topic: 'rentals', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'rentals', locale: 'fr' });
    expect(en).toMatch(/How renting works/);
    expect(en).toMatch(/Rental started/);
    expect(en).toMatch(/WhatsApp cannot search/);
    expect(en).toMatch(/not Shop cart checkout/);
    expect(fr).toMatch(/Comment fonctionne la location/);
    expect(fr).toMatch(/Location commencée/);
    expect(fr).toMatch(/WhatsApp ne peut ni chercher/);
    expect(fr).not.toEqual(en);
  });

  it('returns shopping/food process playbook in English and French', () => {
    const en = getKnowledgeSection({ topic: 'shopping_food', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'shopping_food', locale: 'fr' });
    expect(en).toMatch(/How shopping and food work/);
    expect(en).toMatch(/Separate product lanes/);
    expect(en).toMatch(/Cameroon \(CM\), Gabon \(GA\), and Canada/);
    expect(en).toMatch(/ASAP only/);
    expect(fr).toMatch(/Comment fonctionnent l'achat et la nourriture/);
    expect(fr).toMatch(/Voies produit séparées/);
    expect(fr).toMatch(/ASAP uniquement/);
    expect(fr).not.toEqual(en);
  });

  it('returns registration guidance in English and French', () => {
    const en = getKnowledgeSection({ topic: 'registration', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'registration', locale: 'fr' });
    expect(en).toMatch(/Client — buy/);
    expect(en).toMatch(/On WhatsApp/);
    expect(en).toMatch(/Stripe Connect/);
    expect(en).toMatch(/Cameroon \(CM\), Gabon \(GA\), and Canada/);
    expect(en).toMatch(/Independent Representative Agreement/);
    expect(en).toMatch(/already signed an earlier agent agreement stay eligible/);
    expect(fr).toMatch(/Client — acheter/);
    expect(fr).toMatch(/Sur WhatsApp/);
    expect(fr).toMatch(/Stripe Connect/);
    expect(fr).toMatch(/contrat de représentant indépendant/);
    expect(fr).toMatch(/déjà signé un contrat agent antérieur restent éligibles/);
    expect(fr).not.toEqual(en);
  });

  it('returns services overview including social ads', () => {
    const en = getKnowledgeSection({ topic: 'services_overview', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'services_overview', locale: 'fr' });
    expect(en).toMatch(/Online shop/);
    expect(en).toMatch(/Social media ads for covered stores/);
    expect(en).toMatch(/Export \/ import/);
    expect(fr).toMatch(/Boutique en ligne/);
    expect(fr).toMatch(/Publicités sur les réseaux sociaux/);
    expect(fr).not.toEqual(en);
  });

  it('returns the full export walkthrough in English and French', () => {
    const en = getKnowledgeSection({ topic: 'exports', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'exports', locale: 'fr' });
    expect(en).toMatch(/purchase order \(bon de commande \/ PO\)/);
    expect(en).toMatch(/proforma/);
    expect(en).toMatch(/invoice/);
    expect(en).toMatch(/wire in CAD/);
    expect(en).toMatch(/Democratic Republic of the Congo \(RDC, CD\)/);
    expect(fr).toMatch(/bon de commande \(PO\)/);
    expect(fr).toMatch(/proforma/);
    expect(fr).toMatch(/facture/);
    expect(fr).toMatch(/virement en CAD/);
    expect(fr).not.toEqual(en);
  });

  it('returns agent faq with delivery share and referral example', () => {
    const en = getKnowledgeSection({ topic: 'agent_faq', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'agent_faq', locale: 'fr' });
    expect(en).toMatch(/documented share: 80%/);
    expect(en).toMatch(/Boutique Marie/);
    expect(en).toMatch(/become-a-delivery-agent/);
    expect(en).toMatch(/advantages of being an agent/);
    expect(en).toMatch(/Independent Representative Agreement/);
    expect(en).toMatch(/already signed an earlier agent agreement stay eligible/);
    expect(fr).toMatch(/part documentée : 80 %/);
    expect(fr).toMatch(/Boutique Marie/);
    expect(fr).toMatch(/avantages d'être agent/);
    expect(fr).toMatch(/contrat de représentant indépendant/);
    expect(fr).toMatch(/déjà signé un contrat agent antérieur restent éligibles/);
    expect(fr).not.toEqual(en);
  });

  it('includes enterprise onboarding steps in seller faq', () => {
    const en = getKnowledgeSection({ topic: 'seller_faq', locale: 'en' });
    const fr = getKnowledgeSection({ topic: 'seller_faq', locale: 'fr' });
    expect(en).toMatch(/Enterprise \/ larger merchants/);
    expect(en).toMatch(/first name, last name, and email/);
    expect(en).toMatch(/Stripe Connect/);
    expect(en).toMatch(/always share https:\/\/www\.rendasua\.com\/for-business/);
    expect(fr).toMatch(/Entreprise \/ grands commerces/);
    expect(fr).toMatch(/prénom, nom et e-mail/);
    expect(fr).toMatch(/partagez toujours https:\/\/www\.rendasua\.com\/for-business/);
  });
});