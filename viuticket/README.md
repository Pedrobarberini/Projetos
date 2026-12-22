# ViuTicket

Demonstração de bilheteria com 240 lugares, seleção 2D e vista 3D estimada. A planta, os eventos de 2027 e os preços são fictícios. A confirmação de pedido simula uma compra. Não há cobrança nem emissão de ingressos válidos.

[Abrir a demonstração no Firebase Hosting](https://viuticket-286d25af0e.web.app/). Os pedidos desta versão ficam no navegador de cada visitante.

## Aparência

O primeiro acesso usa o tema escuro Estreia, mesmo em dispositivos configurados no modo claro. Use a chave de lua e sol no cabeçalho para alternar entre Estreia e o tema claro Jade. A preferência fica no navegador, em `viuticket.theme`, e vale para as abas abertas no mesmo endereço. Quando o armazenamento está bloqueado, a troca vale até recarregar a página.

## Visão 3D

Em **Vista geral**, toque para selecionar ou retirar uma poltrona. Arraste para girar e inclinar a planta. Em **Da cadeira**, a câmera fica na posição da poltrona atual. O minimapa indica a posição e o campo de visão. Use as setas para comparar as cadeiras do pedido ou, com o carrinho vazio, percorrer as disponíveis. O botão de centralização ou a tecla Home restaura a direção inicial. A miniatura no pedido abre a vista da cadeira diretamente.

A cena usa uma malha tridimensional com teste de profundidade. Em dispositivos sem WebGL 2, o navegador renderiza a mesma geometria por software. O cenário e as medidas verticais são ilustrativos.

## Executar

Use Node.js 24 e pnpm 11.25.0 na raiz do projeto.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm start
```

Abra http://localhost:3000. Para desenvolvimento rápido, `pnpm start` executa a lógica da API e o armazenamento no mesmo processo do Miniflare. Os dados de D1 e R2 ficam em `.wrangler/dev`. Para testar uma disputa, abra dois perfis de navegador e tente confirmar a mesma cadeira.

Para testar a integração completa, execute `pnpm run test:firebase`. O teste usa o projeto fictício `demo-viuticket`, os emuladores de Hosting e Functions nas portas 5010 e 5011 e uma instância temporária do Worker com D1 e R2. A chave aleatória do teste fica em `functions/.secret.local` até o encerramento. Se esse arquivo já existir, o teste para antes de sobrescrevê-lo. O teste confere o acesso à planta e à foto, o preço calculado no servidor, a disputa pela mesma cadeira, a repetição de um pedido e o isolamento do histórico entre sessões.

## Dados

| Componente | Função |
| --- | --- |
| Firebase Hosting | Entrega os arquivos de `dist/` e encaminha `/api/**` para a função `viuticketApi`. |
| Cloud Functions for Firebase | Executa a API em Node.js 24 na região `us-central1`. Valida as entradas e a sessão, calcula o total em centavos e determina o prazo das reservas. |
| Cloudflare Worker | Recebe somente operações específicas de armazenamento autenticadas por uma chave compartilhada com a função. |
| D1 | Guarda os pedidos e os lugares temporariamente ocupados. O lote atômico e a chave única por evento e cadeira impedem confirmações simultâneas. |
| R2 | Guarda a planta em JSON e a imagem do palco. O Worker só expõe esses dois objetos do bucket. |
| Navegador | Armazena o identificador aleatório da sessão no modo conectado. O D1 recebe apenas seu hash. |

A fonte da planta é `functions/catalog.js`. A vista 3D usa as mesmas posições e a mesma curva do palco da planta 2D. A escala, a elevação estimada de 18 cm por fileira e a altura dos olhos de 1,23 m estão em `venue.js`. Atualize a versão das chaves de mídia no catálogo quando substituir os objetos publicados.

O site consulta `GET /api/layout`, `GET /api/stage` e `GET /api/availability`. A criação de pedidos em `POST /api/orders` e a consulta de histórico em `GET /api/orders` exigem o identificador de sessão no cabeçalho `Authorization`. O navegador só recebe seu próprio histórico. A função envia ao Worker o hash do identificador.

O cliente envia até dez lugares por simulação. A API valida a modalidade e ignora o preço informado pelo navegador. Cada confirmação ocupa os lugares por 15 minutos. A consulta de disponibilidade ignora ocupações vencidas, e o próximo pedido limpa esses registros. O histórico permanece na tabela de pedidos e mostra até 50 registros da sessão. Limpar os dados do navegador remove o acesso ao histórico.

## GitHub Actions

O [fluxo ViuTicket](https://github.com/Pedrobarberini/Projetos/actions/workflows/viuticket.yml) executa os testes em pull requests para a `main`, em envios para a `main` que alteram a ViuTicket e em execuções manuais. O pacote `viuticket-hosting` contém o site compilado e a configuração de demonstração. O fluxo guarda esse pacote por sete dias. Os testes de pull requests não recebem credenciais do Google.

A publicação exige a revisão atual da `main`, os testes aprovados e duas variáveis de repositório. Ela envia somente a demonstração estática ao Hosting e compara o HTML e todos os arquivos de `dist/assets/` com o pacote testado. A API integrada tem um processo separado, descrito abaixo. Para exigir aprovação humana antes de entrar na `main`, configure regras de proteção da branch no GitHub.

### Conexão inicial com o Google

No Google Cloud Shell, use a conta autorizada para administrar a ViuTicket e execute na raiz do repositório atualizado.

```sh
bash viuticket/scripts/configurar-actions.sh viuticket-286d25af0e
```

O script procura o projeto salvo pela publicação da demonstração ou um único projeto ativo chamado ViuTicket. Se não encontrar nenhum, cria um projeto dedicado e publica a demonstração inicial. Também é possível informar o ID como argumento para selecionar o projeto. Use somente projetos exclusivos para a demonstração, com ID iniciado por `viuticket-`. O Hosting padrão desse projeto receberá as próximas publicações.

A conexão usa Workload Identity Federation e uma conta de serviço com `roles/firebasehosting.admin`. A condição verifica os IDs numéricos do repositório e do proprietário, o arquivo do workflow, o evento e a branch. A autenticação usa tokens temporários. Mantenha chaves privadas e códigos de autenticação fora do repositório.

Com o GitHub CLI autorizado para gerenciar variáveis e disparar workflows, o script registra os dois identificadores públicos e inicia a primeira execução. Se ele exibir instruções para o cadastro manual, salve `VIUTICKET_PROJECT_ID` e `VIUTICKET_PROJECT_NUMBER` nas [variáveis do Actions](https://github.com/Pedrobarberini/Projetos/settings/variables/actions). Abra o fluxo ViuTicket, escolha **Run workflow** e selecione `main`. Alterações no IAM do Google podem levar alguns minutos para entrar em vigor.

## Demonstração pública no Firebase Hosting

O projeto da demonstração é `viuticket-286d25af0e`. Para atualizá-lo, use o fluxo ViuTicket na `main`. Evite executar `--criar` em uma nova cópia do repositório, pois o ID salvo em `.firebase/` é local.

No PowerShell ou no Bash, execute os comandos abaixo em `viuticket/` para compilar e testar a demonstração sem publicar.

```sh
pnpm install --frozen-lockfile
pnpm run test:hosting
```

Para apenas gerar `dist/` e `firebase.demo.generated.json`, use `pnpm run build:demo`. Os dois comandos desativam a API no build e excluem a reescrita para Functions. No Windows, os scripts iniciados pelo pnpm reutilizam sua CLI mesmo quando o sistema oferece apenas `pnpm.cmd`.

### Criação de uma demonstração separada

Para publicar a interface com o mapa 2D e a vista 3D sem ativar o plano Blaze, use o [Google Cloud Shell](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https%3A%2F%2Fgithub.com%2FPedrobarberini%2FProjetos.git) com a conta Google que será proprietária do projeto. Autorize o Cloud Shell quando solicitado. A conta precisa poder criar projetos. Na raiz do repositório, entre na pasta `viuticket`.

```sh
cd viuticket
bash scripts/firebase-demo.sh --criar
```

Para compartilhar a administração **apenas do Hosting**, acrescente o e-mail da conta Google do colaborador ao final do comando. Isso requer o Google Cloud CLI (`gcloud`) e a permissão de alterar a política de acesso do projeto. A função `roles/firebasehosting.admin` permite publicar e excluir conteúdo do Hosting. Confirme que a conta do gcloud é a mesma usada na CLI do Firebase. O acesso ao GitHub é separado.

A primeira execução cria um projeto dedicado com identificador aleatório e registra o ID em `.firebase/viuticket-demo-project`, ignorado pelo Git. Execute novamente na mesma pasta para reutilizá-lo. Guarde o ID, pois usar uma cópia nova do repositório sem esse arquivo cria outro projeto. Se a autenticação da CLI for necessária, execute `pnpm dlx firebase-tools@16.0.1 login --no-localhost` e conclua a autorização no terminal.

A demonstração guarda as simulações no navegador de cada visitante. Ela não publica funções, não sincroniza pedidos e não movimenta dinheiro. Para conferir os arquivos no emulador local, execute `bash scripts/firebase-demo.sh --testar`. Para compartilhar dados entre dispositivos, use o fluxo integrado abaixo.

## Publicação integrada com Cloud Functions, D1 e R2

Use um projeto diferente de `viuticket-286d25af0e` enquanto o Actions publicar a demonstração nesse destino. Para migrar o mesmo domínio, primeiro altere ou desative o deploy estático. Caso contrário, o próximo envio à `main` substituirá a interface integrada.

Valide a compilação da interface, o carregamento da função e o pacote do Worker antes de publicar.

```sh
pnpm run publicar --dry-run
```

Em um terminal interativo, autentique as CLIs nas contas que receberão o projeto. O deploy de Cloud Functions de segunda geração exige o plano Blaze. A função usa de zero a três instâncias. Secret Manager, computação e tráfego podem gerar custos. Na Cloudflare, habilite o R2 e um endereço workers.dev na conta de destino. Verifique as condições de cobrança dos provedores antes de criar recursos.

```sh
pnpm dlx firebase-tools@16.0.1 login
pnpm dlx firebase-tools@16.0.1 projects:list
pnpm exec wrangler login
pnpm exec wrangler whoami
```

Em uma sessão remota, o Firebase também aceita `pnpm dlx firebase-tools@16.0.1 login --no-localhost`. Mantenha as credenciais e os códigos de login fora do Git e do chat.

Na primeira publicação, use um projeto Firebase dedicado à ViuTicket. Se os recursos da Cloudflare ainda não existirem, crie-os uma vez na conta de destino e anote o UUID do D1.

```sh
pnpm exec wrangler d1 create vibra-ingressos --no-update-config
pnpm exec wrangler r2 bucket create vibra-ingressos-media
```

Substitua os dois argumentos pelo ID do projeto Firebase e pelo UUID do D1. Confira os destinos antes de executar. O comando atualiza o Worker `viuticket-storage`, os objetos do bucket, a função `viuticketApi` e o site padrão do projeto Firebase indicado.

Na primeira publicação, use `--init-storage` para gerar uma chave de 32 bytes. O script envia a chave por entrada padrão ao Secret Manager do Firebase em `VIUTICKET_STORAGE`, junto com o endereço do Worker, e à Cloudflare em `VIUTICKET_STORAGE_KEY`. A chave não entra no pacote do site. O Worker recusa chamadas sem a chave e o script evita substituir uma chave existente no Worker.

```sh
pnpm run publicar ID_DO_FIREBASE UUID_DO_D1 --init-storage
```

Nas atualizações, preserve a chave.

```sh
pnpm run publicar ID_DO_FIREBASE UUID_DO_D1
```

O script aplica as migrações, envia a planta e a imagem para o R2, publica o Worker e faz o deploy da função. Ele testa a disponibilidade, a planta e a foto na função antes de atualizar o Hosting e repete as consultas pelo site publicado. Uma falha interrompe as etapas seguintes. As mudanças já aplicadas permanecem. Os dois domínios padrão do Firebase estão habilitados em `functions/index.js`. Para usar um domínio próprio, inclua a origem HTTPS na lista permitida.

## Versão independente

`pnpm dev` abre a interface com Vite. Sem `VITE_API_URL`, os pedidos ficam somente no navegador. Para gerar o HTML independente `ViuTicket.html` incluído no ZIP, execute os comandos sem essa variável.

```sh
pnpm build
python3 export.py
```

O modo independente usa uma cópia da planta e da imagem. A foto de demonstração é do [Unsplash](https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3).

## Limites para vendas reais

O modelo atual usa sessões anônimas e admite meia-entrada sem comprovação. Para operar vendas reais, implemente autenticação, proteção contra abuso, validação das regras comerciais, pagamentos com confirmação pelo servidor, emissão de ingressos, cancelamento e política de retenção de dados.
