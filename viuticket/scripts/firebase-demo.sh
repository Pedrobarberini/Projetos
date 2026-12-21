#!/usr/bin/env bash
# Publicação independente da demonstração em um novo projeto Firebase Hosting.
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:-}
visitor=${2:-}
if [[ "$mode" != --criar && "$mode" != --testar ]] || [[ $# -gt 2 ]]; then
  echo "Uso: bash scripts/firebase-demo.sh --criar [email] ou --testar" >&2
  exit 2
fi
if [[ -n "$visitor" ]]; then
  if [[ ! "$visitor" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}$ || "$mode" == --testar ]]; then
    echo 'Confira o e-mail informado para o Firebase Hosting.' >&2
    exit 2
  fi
  command -v gcloud >/dev/null || { echo 'O convite requer o gcloud. Use o Google Cloud Shell.' >&2; exit 1; }
fi
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=22?0:1)' 2>/dev/null; then
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    source "$HOME/.nvm/nvm.sh"
    nvm install 24
  else
    echo 'Instale Node.js 24 antes de publicar.' >&2
    exit 1
  fi
fi
if command -v pnpm >/dev/null; then
  manager=(pnpm)
elif command -v corepack >/dev/null; then
  manager=(corepack pnpm)
else
  echo 'Instale o pnpm 11.25.0 para continuar.' >&2
  exit 1
fi
firebase_cli() {
  "${manager[@]}" dlx firebase-tools@16.0.1 "$@"
}
"${manager[@]}" install --frozen-lockfile
VITE_API_URL='' "${manager[@]}" run build
node --input-type=module <<'JS'
import {readFileSync,writeFileSync} from "node:fs";
const {hosting}=JSON.parse(readFileSync("firebase.json","utf8"));
delete hosting.rewrites;
writeFileSync("firebase.demo.generated.json",JSON.stringify({
  hosting,emulators:{hosting:{host:"127.0.0.1",port:5010},ui:{enabled:false}}
},null,2));
JS

if [[ "$mode" == --testar ]]; then
  firebase_cli emulators:exec --config firebase.demo.generated.json --only hosting \
    --project demo-viuticket "node scripts/check-hosting.mjs http://127.0.0.1:5010"
  exit 0
fi

mkdir -p .firebase
state=.firebase/viuticket-demo-project
if [[ ! -s "$state" ]]; then
  id="viuticket-$(node -p 'require("node:crypto").randomBytes(5).toString("hex")')"
  echo "Criando projeto $id"
  firebase_cli projects:create "$id" --display-name ViuTicket --non-interactive
  printf '%s\n' "$id" > "$state"
fi
project=$(cat "$state")
[[ "$project" =~ ^viuticket-[a-f0-9]{10}$ ]] || { echo 'ID local inválido.' >&2; exit 1; }
echo "Projeto da demonstração: $project"
firebase_cli deploy --only hosting --config firebase.demo.generated.json --project "$project" --non-interactive
echo "https://$project.web.app/"
if [[ -n "$visitor" ]]; then
  gcloud projects add-iam-policy-binding "$project" --member="user:$visitor" \
    --role=roles/firebasehosting.admin --condition=None --quiet --format=none
  echo "Permissão no Firebase Hosting concedida a $visitor."
fi
node scripts/check-hosting.mjs "https://$project.web.app"
