#!/usr/bin/env bash
# Génère les identifiants de la pile CI jetable et les écrit dans le fichier d'environnement donné (par défaut .env.ci).
#
# Aucun mot de passe n'est stocké dans le dépôt : chaque exécution de la CI en tire de nouveaux, uniques, qui disparaissent
# avec le runner. Le fichier .env.ci suivi par git contient ces clés VIDES ; cette étape les remplit avant `docker compose`.
# Valeurs hexadécimales (+ suffixe) : pas de caractère spécial, donc sûres à « sourcer » dans un shell.
set -euo pipefail

ENV_FILE="${1:-.env.ci}"
[ -f "$ENV_FILE" ] || { echo "Fichier introuvable : $ENV_FILE" >&2; exit 1; }

password() { printf '%sAa1' "$(openssl rand -hex 12)"; }

PGADMIN="$(password)" # PGADMIN_DEFAULT_PASSWORD et PASSWORD doivent rester identiques

declare -A VALUES=(
  [PG_PASS]="$(password)"
  [AUTH_JWT_SECRET]="$(openssl rand -hex 32)"
  [ADMIN_SEED_PASSWORD]="$(password)"
  [E2E_STUDENT_PASSWORD]="$(password)"
  [E2E_TEACHER_PASSWORD]="$(password)"
  [PGADMIN_DEFAULT_PASSWORD]="$PGADMIN"
  [PASSWORD]="$PGADMIN"
)

for key in "${!VALUES[@]}"; do
  sed -i "/^${key}=/d" "$ENV_FILE"
  printf '%s=%s\n' "$key" "${VALUES[$key]}" >> "$ENV_FILE"
  # Masque la valeur dans les journaux GitHub Actions (sans effet hors Actions)
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::${VALUES[$key]}"
done
echo "Identifiants CI générés dans $ENV_FILE : ${!VALUES[*]}"
