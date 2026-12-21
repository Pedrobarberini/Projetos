#!/usr/bin/env bash
# Vincula apenas o Hosting da ViuTicket ao workflow oficial. Não cria chaves.
set -euo pipefail
cd "$(dirname "$0")/.."

repo=Pedrobarberini/Projetos
repo_id=1232503594
owner_id=146137498
pool=viuticket-actions
provider=github
account=viuticket-hosting
state=.firebase/viuticket-demo-project
die() { echo "$*" >&2; exit 1; }
command -v gcloud >/dev/null || die "Execute no Google Cloud Shell."
[[ $# -le 1 ]] || die "Uso: bash scripts/configurar-actions.sh [ID_DO_PROJETO]"
active=$(gcloud auth list --filter=status:ACTIVE --format='value(account)')
[[ -n "$active" ]] || die "Autorize o acesso do Cloud Shell à sua conta Google."
echo "Conta Google ativa: $active"
project=${1:-}
if [[ -z "$project" && -s "$state" ]]; then
  project=$(cat "$state")
fi
if [[ -z "$project" ]]; then
  matches=$(gcloud projects list --filter='name=ViuTicket AND lifecycleState=ACTIVE' --format='value(projectId)')
  [[ "$matches" != *$'\n'* ]] || die "Há vários projetos ViuTicket. Execute novamente com o ID desejado."
  project=$matches
fi
if [[ -z "$project" ]]; then
  echo "Criando o projeto dedicado e publicando a demonstração inicial."
  bash scripts/firebase-demo.sh --criar
  project=$(cat "$state")
fi
[[ "$project" =~ ^viuticket-[a-z0-9-]+$ ]] || die "Use o ID de um projeto exclusivo da ViuTicket (viuticket-...)."
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
[[ "$number" =~ ^[0-9]+$ ]] || die "Não foi possível identificar o número do projeto."
echo "Projeto selecionado: $project ($number)"
sa="$account@$project.iam.gserviceaccount.com"
cloud() { gcloud --project="$project" --quiet "$@"; }
cloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com

if ! cloud iam service-accounts describe "$sa" >/dev/null 2>&1; then
  cloud iam service-accounts create "$account" --display-name="ViuTicket Hosting via GitHub"
fi
pools() { cloud iam workload-identity-pools "$@" --location=global; }
if ! pools describe "$pool" >/dev/null 2>&1; then
  pools create "$pool" --display-name="ViuTicket GitHub Actions"
fi
providers() { pools providers "$@" --workload-identity-pool="$pool"; }
existing=$(providers list --format='value(name)')
condition="assertion.repository_id == '$repo_id' && assertion.repository_owner_id == '$owner_id' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '$repo/.github/workflows/viuticket.yml@refs/heads/main' && assertion.event_name in ['push', 'workflow_dispatch']"
issuer=https://token.actions.githubusercontent.com
mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id"
if [[ -z "$existing" ]]; then
  providers create-oidc "$provider" --issuer-uri="$issuer" --attribute-mapping="$mapping" --attribute-condition="$condition"
else
  [[ "$existing" != *$'\n'* && "$existing" == */providers/github ]] || die "O pool existente tem outro provedor. Nenhuma permissão concedida."
  [[ "$(providers describe "$provider" --format='value(oidc.issuerUri)')" == "$issuer" ]] || die "Emissor inesperado."
  [[ "$(providers describe "$provider" --format='value(attributeCondition)')" == "$condition" ]] || die "A condição do provedor existente é diferente. Revise a configuração antes de alterar permissões."
fi
member="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/$repo_id"
cloud iam service-accounts add-iam-policy-binding "$sa" --role=roles/iam.workloadIdentityUser --member="$member" --condition=None --format=none
cloud projects add-iam-policy-binding "$project" --role=roles/firebasehosting.admin --member="serviceAccount:$sa" --condition=None --format=none
echo "Conexão do Google configurada. Identificadores públicos:"
echo "VIUTICKET_PROJECT_ID=$project"
echo "VIUTICKET_PROJECT_NUMBER=$number"

if command -v gh >/dev/null && gh auth status --hostname github.com >/dev/null 2>&1; then
  if gh variable set VIUTICKET_PROJECT_ID --repo "$repo" --body "$project" &&
     gh variable set VIUTICKET_PROJECT_NUMBER --repo "$repo" --body "$number"; then
    echo "Variáveis configuradas no GitHub."
    gh workflow run viuticket.yml --repo "$repo" --ref main
    echo "Acompanhe em https://github.com/$repo/actions/workflows/viuticket.yml"
    exit 0
  fi
fi
echo "Cadastre os dois valores em https://github.com/$repo/settings/variables/actions e execute o workflow ViuTicket na main."
