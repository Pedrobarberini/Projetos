# ViuTicket

Demonstração de bilheteria com 240 lugares, seleção 2D e vista 3D estimada. A planta, os eventos de 2027 e os preços são fictícios. A confirmação de pedido simula uma compra. Não há cobrança nem emissão de ingressos válidos.

[Abrir a demonstração no Firebase Hosting](https://viuticket-286d25af0e.web.app/). As reservas confirmadas valem por 15 minutos e ficam visíveis no mapa de todos os visitantes do mesmo evento. O histórico é privado de cada sessão.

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

Para testar a integração com o Firebase, use Java 25 ou superior e `pnpm run test:firebase`. O teste usa o projeto fictício `demo-viuticket`, Hosting na porta 5010, Functions em 5011 e Firestore em 8086. Nenhum teste automatizado cria pedidos no projeto público.

## Reservas compartilhadas

O site oficial usa o projeto `viuticket-286d25af0e`, com o plano Blaze, Cloud Functions de segunda geração e Firestore Standard em São Paulo (`southamerica-east1`). A simulação não cobra nem gera ingresso válido. Os pedidos da antiga demonstração local continuam no navegador de origem e não são enviados ao banco.

- Escolher a cadeira não a bloqueia. A confirmação ocupa todos os lugares do pedido por 15 minutos. O mapa consulta a disponibilidade ao ganhar foco, ao voltar a ficar visível e a cada 20 segundos com a aba ativa e sem diálogo aberto.
- O servidor confere o evento, a sessão, o tipo de ingresso, o limite de dez lugares e o preço em centavos. A confirmação sempre consulta o estado atual no Firestore. Se a mesma poltrona for pedida por duas sessões, uma recebe HTTP 201 e a outra recebe 409. Nenhuma cadeira da tentativa rejeitada fica ocupada.
- Cada documento `events/{evento}` contém até 240 prazos de ocupação. O relógio do servidor decide quando o assento volta a ficar livre. A próxima confirmação do evento remove prazos vencidos. Não há rotina agendada nem dependência da remoção física do registro para liberar o lugar.
- A transação grava a ocupação e o pedido em `sessions/{hash}/orders/{id}`. Repetir um pedido idêntico na mesma sessão devolve o recibo original sem renovar o prazo. Alterar o pedido com o mesmo ID gera conflito. O histórico mostra os 50 pedidos mais recentes. O fim da reserva não apaga o pedido.
- `GET /api/layout` devolve as coordenadas de `functions/catalog.js`, `GET /api/stage` entrega a foto e `GET /api/availability` devolve apenas pares de evento e cadeira. O pré-deploy copia `show.jpg` para o pacote da função. A API publicada não usa Cloudflare, D1, R2 nem chaves privadas.
- `GET /api/orders` e `POST /api/orders` exigem o identificador aleatório da sessão como Bearer. Só o hash é usado no caminho do banco. Qualquer pessoa com esse identificador pode consultar a sessão. Limpar o armazenamento local remove o acesso. Não há contas autenticadas.
- Não há acesso direto ao Firestore pelos clientes. As regras negam leituras e escritas em qualquer caminho, inclusive subcoleções. A função usa o Admin SDK e a conta `viuticket-api` com `roles/datastore.user`. Os testes conferem o bloqueio direto, a concorrência, os conflitos em lote, a idempotência, a expiração, a separação por evento e o isolamento do histórico.

## Publicação

### API e banco

Use uma conta Google autorizada e execute em `viuticket/`. Os comandos abaixo validam e publicam exclusivamente a função, as regras e os índices. A simulação de deploy da CLI consulta o projeto e pode habilitar APIs necessárias no Google Cloud.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run test:firebase
pnpm run publicar --dry-run
pnpm run publicar viuticket-286d25af0e
```

A função `viuticketApi` usa Node.js 24, de zero a três instâncias e tempo limite de 20 segundos. Preserve a compatibilidade com o site ativo ao publicar mudanças de API. Monitore o [uso do projeto](https://console.firebase.google.com/project/viuticket-286d25af0e/usage) e os alertas de faturamento. O limite de instâncias não fixa um teto de cobrança.

### GitHub Actions e Hosting

O [fluxo ViuTicket](https://github.com/Pedrobarberini/Projetos/actions/workflows/viuticket.yml) testa pull requests para a `main`, envios à `main` que alteram a ViuTicket e execuções manuais. Publicações exigem a revisão atual da `main`, os testes aprovados e as variáveis de repositório `VIUTICKET_PROJECT_ID` e `VIUTICKET_PROJECT_NUMBER`. Pull requests não recebem acesso ao Google.

O fluxo verifica a API já publicada, envia o pacote conectado de `pnpm run build:live` e testa o HTML, todos os arquivos em `dist/assets/` e as rotas públicas. O artefato `viuticket-hosting` fica disponível por sete dias. A configuração gerada aponta `/api/**` para o serviço Cloud Run da função em São Paulo.

A conta `viuticket-hosting` tem `roles/firebasehosting.admin` no projeto. Para o Hosting validar a rota durante a publicação, o papel personalizado `viuticketHostingRoute` concede apenas `run.services.get` no serviço `viuticketapi`. O Actions não pode editar a função, acessar diretamente o banco ou publicar regras. Se o serviço for excluído e recriado, restaure o vínculo antes de publicar o site.

O vínculo OIDC existente usa Workload Identity Federation. A condição valida os IDs do repositório e do proprietário, o arquivo do workflow, os eventos e a branch. Para conferir ou restaurar o vínculo pelo Google Cloud Shell, use `bash scripts/configurar-actions.sh viuticket-286d25af0e`. Não crie outro projeto nem gere uma chave.

### Demonstração independente

`pnpm run test:hosting` testa a variante sem API no emulador. `pnpm run build:demo` gera o site independente para uso local. Não envie esse pacote para o domínio das reservas compartilhadas.

## Versão independente

`pnpm dev` abre a interface com Vite. Sem `VITE_API_URL`, os pedidos ficam somente no navegador. Para gerar o HTML independente `ViuTicket.html` incluído no ZIP, execute os comandos sem essa variável.

```sh
pnpm build
python3 export.py
```

O modo independente usa uma cópia da planta e da imagem. A foto de demonstração é do [Unsplash](https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3).

## Limites para vendas reais

O modelo atual usa sessões anônimas e admite meia-entrada sem comprovação. Para operar vendas reais, implemente autenticação, proteção contra abuso, validação das regras comerciais, pagamentos com confirmação pelo servidor, emissão de ingressos, cancelamento e política de retenção de dados.
