#!/usr/bin/env bash
# Vincula o Hosting e a consulta da rota da API ao workflow oficial.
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
project=${project:-viuticket-286d25af0e}
[[ "$project" == viuticket-286d25af0e ]] || die "O workflow usa apenas o projeto oficial das reservas."
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
[[ "$number" == 220645726009 ]] || die "Número do projeto diferente do esperado."
echo "Projeto selecionado: $project ($number)"
sa="$account@$project.iam.gserviceaccount.com"
cloud() { gcloud --project="$project" --quiet "$@"; }
cloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com
region=southamerica-east1
service=viuticketapi
route_role=viuticketHostingRoute
cloud run services describe "$service" --region="$region" --format=none ||
  die "Publique a função de reservas antes de configurar a rota do Hosting."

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
# Para publicar a rota, o Hosting verifica os metadados do serviço no Cloud Run.
if ! cloud iam roles describe "$route_role" --format=none 2>/dev/null; then
  cloud iam roles create "$route_role" --title="ViuTicket Hosting Route" \
    --permissions=run.services.get --stage=GA --format=none
fi
permissions=$(cloud iam roles describe "$route_role" --format='value(includedPermissions)')
[[ "$permissions" == run.services.get ]] || die "O papel da rota tem permissões inesperadas."
cloud run services add-iam-policy-binding "$service" --region="$region" \
  --role="projects/$project/roles/$route_role" --member="serviceAccount:$sa" --condition=None --format=none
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
