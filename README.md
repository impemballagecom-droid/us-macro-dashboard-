# US Macro Dashboard — SP500 / ES / MES

Dashboard qui agrège les données macro, earnings et positionnement institutionnel
qui influencent le SP500 (et donc ES/MES), avec un brief de synthèse généré par Claude.

## Modules

| Module | Source | Clé nécessaire | Coût |
|---|---|---|---|
| Taux, inflation, liquidité Fed | FRED (St Louis Fed) | `FRED_API_KEY` | Gratuit, illimité |
| Calendrier earnings + surprises EPS | Finnhub | `FINNHUB_API_KEY` | Gratuit (free tier) |
| Positionnement COT (E-mini S&P 500) | CFTC (Socrata) | Aucune | Gratuit |
| Détail financier par ticker (backup) | SEC EDGAR | Aucune | Gratuit |
| Brief de synthèse | API Anthropic | `ANTHROPIC_API_KEY` | Payant à l'usage (~centimes/brief) |

## Setup

1. **Récupérer les clés gratuites** :
   - FRED : https://fred.stlouisfed.org/docs/api/api_key.html (inscription en 2 min)
   - Finnhub : https://finnhub.io/register (free tier, 60 appels/min)
   - Anthropic : https://console.anthropic.com (déjà utilisé pour PrepSeance)

2. **Installer les dépendances**
   ```bash
   cd us-macro-dashboard
   npm install
   ```

3. **Configurer les variables d'environnement sur Netlify**
   Dans le dashboard Netlify du site → Site settings → Environment variables :
   - `FRED_API_KEY`
   - `FINNHUB_API_KEY`
   - `ANTHROPIC_API_KEY`

4. **Déployer**
   - Push ce dossier sur un repo GitHub/GitLab, puis "New site from Git" sur Netlify, ou
   - `netlify deploy --prod` en local avec la CLI Netlify

5. **Avant le premier déploiement réel** : dans `netlify/functions/sec-edgar.js`,
   remplace `USER_AGENT` par ton propre email — la SEC bloque les requêtes sans contact valide.

## Limites du free tier à surveiller

- **Finnhub free** : le calendrier earnings global peut être limité en profondeur historique — suffisant pour un usage prospectif (14 jours à venir).
- **FRED** : aucune limite significative en usage normal.
- **CFTC/COT** : publié une fois par semaine (vendredi), données arrêtées au mardi. Ne pas s'attendre à du temps réel ici — c'est un indicateur de fond, pas intraday.
- **Prix ES/MES en temps réel** : pas encore branché. A faire via l'API Tradovate directement (le plus logique vu ton setup), ou Databento si tu veux une source tierce.

## Prochaines étapes possibles

- Brancher le flux prix Tradovate pour superposer catalyseurs macro et mouvement de prix ES/MES en direct
- Ajouter un calcul de "beat rate" agrégé du SP500 (% d'entreprises qui battent le consensus ce trimestre)
- Stocker un historique (base de données) pour comparer les briefs jour après jour
- Notifications avant les gros catalyseurs (CPI, FOMC, NFP) — cron Netlify + email/SMS
