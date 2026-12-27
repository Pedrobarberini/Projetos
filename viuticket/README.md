# ViuTicket

Demonstração de bilheteria com mapas configuráveis por evento, seleção 2D e vista 3D estimada. A planta, os eventos de 2027 e os preços são fictícios. A confirmação de pedido simula uma compra. Não há cobrança nem emissão de ingressos válidos.

[Abrir a demonstração no Firebase Hosting](https://viuticket-286d25af0e.web.app/). As reservas confirmadas valem por 15 minutos. Todos os visitantes do evento veem os lugares ocupados. O histórico fica vinculado à conta Google ou à sessão de visitante.

## Agenda de eventos

A página inicial e a [agenda](https://viuticket-286d25af0e.web.app/eventos) mostram a programação de São Paulo. Pesquise por nome ou local, filtre por estilo e abra um cartão ou um destaque. Cada apresentação tem uma página própria, com data, horário, local e valores de inteira e meia-entrada. **Escolher lugares** abre o mapa 2D e a vista 3D. Os links de [detalhes](https://viuticket-286d25af0e.web.app/evento/aurora-live-tour) e de [lugares](https://viuticket-286d25af0e.web.app/evento/aurora-live-tour/lugares) podem ser compartilhados. Nenhuma seleção de poltronas ou informação de conta é enviada no link.

O site carrega os eventos publicados e futuros em `GET /api/catalog`. O mapa consulta `/api/availability/{id}`. Em eventos acima de 2.048 lugares, a rota `/api/availability/{id}/compact` devolve um bit por cadeira em base64, começando pelo bit menos significativo e omitindo os bytes finais zerados. A ordem de exibição segue a data. Cada evento conserva seu número e endereço mesmo quando o título muda. As três apresentações de exemplo mantêm os bloqueios fictícios até a primeira mudança de planta. Novos eventos começam com todos os lugares livres.

Em mapas grandes, toque na região desejada ou use o seletor de setor para aproximar. O campo de busca localiza cadeiras como **A10** ou **AA15**. Arraste para explorar e use o botão de centralizar para retornar à visão geral. Na vista 3D de eventos com mais de mil lugares, tocar em um setor aproxima a região no mapa 2D.

## Painel administrativo

Entre em [Administração](https://viuticket-286d25af0e.web.app/admin) com a conta Google autorizada. Também há um atalho em **Minha conta** para o administrador.

1. Clique em **Novo evento** ou **Editar**. Preencha nome, data e horário de Brasília, categoria, local, cidade e descrição. Escolha a capa e, se quiser, um banner. O navegador reduz os arquivos JPG, PNG ou WebP de até 12 MB antes do envio.
2. Em **Mapa, setores e preços**, escolha uma das quatro bordas do palco e ajuste seu deslocamento ou escolha **No centro** e defina o lado de cada setor. O primeiro setor de cada lado fica mais perto do palco. As setas mudam a ordem. Informe de 1 a 6 setores com 1 a 1.000 fileiras e 1 a 1.000 cadeiras por fileira em cada um, até 250.000 lugares no total. A prévia mostra a capacidade e as cores. A sequência das fileiras é única no evento e continua em AA, AB e assim por diante. Informe o valor da inteira por setor. A meia é calculada em centavos, com arredondamento para cima quando necessário.
3. Salve um rascunho ou publique. A capa é obrigatória para publicar um evento novo. Retirar um evento da agenda preserva as reservas. Aguarde o vencimento de todas as reservas ativas antes de alterar a distribuição dos assentos ou a posição do palco. Os comprovantes guardam a planta e os preços originais. Uma alteração do cadastro exige que quem estava com o mapa aberto recarregue a página antes de concluir o pedido.
4. Em **Reservas**, consulte as últimas 200 reservas, filtre por evento ou situação e busque pelo código ou pela cadeira. O painel atualiza a cada 30 segundos quando está visível e sem formulário aberto. Os totais de reservas e lugares se referem a essa consulta.

### Montar o mapa sobre uma planta baixa

1. Em **Mapa, setores e preços**, defina os setores, as quantidades e os preços. Clique em **Carregar planta**. São aceitos JPG, PNG, WebP e PDF de até 12 MB. Para PDFs, o painel usa a primeira página. O navegador gera uma imagem JPEG de referência e guarda essa cópia no cadastro ao salvar. Apenas a administração pode carregar a imagem. O mapa público e os pedidos recebem a geometria.
2. Marque o palco arrastando sobre o desenho ou tocando em dois cantos opostos. Faça o mesmo para cada setor. A área seguinte fica selecionada automaticamente. Arraste os quatro pontos para ajustar os contornos ou o interior para mover a área. Os limites podem se tocar. Sobreposições e polígonos cruzados impedem o salvamento.
3. A linha branca indica a frente do palco ou a primeira fileira. Use **Girar frente** para mudar a orientação. Ajuste a altura inicial e o desnível de cada setor. Para pista plana, use zero no desnível. Ao ampliar a imagem, ative **Mover planta** para navegar e **Voltar a marcar** para continuar.
4. Em **+ Parede**, arraste entre as extremidades ou toque uma vez em cada ponta. Para **+ Pilar**, toque no centro. Selecione a estrutura para editar a espessura ou o diâmetro em centímetros, a altura e a elevação da base em metros. Arraste para mover. As extremidades de uma parede também podem ser ajustadas individualmente. O limite é de 64 estruturas por planta.
5. Confira a altura do piso do palco, que começa em 1 m quando há estruturas. Compare **Mapa 2D** e **Vista 3D**. Em **Visibilidade do palco**, filtre os alertas por setor e tipo, clique em uma cadeira da lista ou busque pelo código para conferir a vista. Arraste para girar a câmera.
6. Salve o rascunho ou publique. **Trocar planta** reaproveita os contornos proporcionais à imagem nova. **Retirar planta** restaura o modo automático e exclui a imagem de referência ao salvar.

O diagnóstico estima a visão de uma pessoa sentada com os olhos 1,23 m acima da fileira. O sistema verifica as linhas de visão até 27 pontos a 1,45 m acima do piso do palco e também testa a direção de pilares estreitos entre as amostras. Um contorno laranja tracejado indica visão parcial. O vermelho contínuo indica obstrução em todos os pontos avaliados. Os avisos acompanham o pedido e o comprovante. Os lugares continuam disponíveis para reserva.

A escala horizontal vem das distâncias entre assentos e fileiras. A estimativa considera somente paredes e pilares marcados. Pessoas, equipamentos e outras estruturas que aparecem apenas na imagem ficam fora do cálculo. Confira as condições do local antes de anunciar a visibilidade de um assento.

O Admin SDK verifica o token Google, o e-mail verificado e a correspondência com `VIUTICKET_ADMIN_EMAIL` no servidor. Antes de publicar a função em outra máquina, configure essa variável em `functions/.env.viuticket-286d25af0e`, ignorado pelo Git. Sem a variável, nenhum usuário entra no painel. O emulador usa uma conta de teste exclusiva do projeto fictício. Os clientes continuam sem acesso direto ao Firestore.

O documento `program/current` mantém até 100 cadastros. Antes da primeira gravação a API usa `functions/program.js`. As imagens JPEG ficam em documentos separados de `art`. Eventos e imagens são gravados juntos. Ao reservar, a transação verifica a revisão publicada, calcula o preço e salva os dados do evento no pedido. O relatório usa o índice de grupo de coleções `orders.createdAt` e não envia tokens, identificadores de sessão nem contatos ao painel.

As fotos ilustrativas são do Unsplash e estão incluídas no pacote da interface. Veja o [destaque](https://unsplash.com/photos/silhouette-of-woman-singing-on-stage-lds8U6yTP9w) e as capas de [Aurora Live Tour](https://images.unsplash.com/photo-1506157786151-b8491531f063), [Horizonte Acústico](https://images.unsplash.com/photo-1510915361894-db8b60106cb1) e [Festival Neon](https://images.unsplash.com/photo-1470225620780-dba8ba36b745).

## Reservar e consultar o comprovante

1. Confira os preços por setor na página do show. O mapa começa sem seleção. Escolha as poltronas ou use **Sugerir lugares** para buscar até dez assentos juntos no mesmo setor e na mesma fileira. A sugestão evita corredores e só substitui o pedido quando você aceita.
2. Em **Seu pedido**, escolha inteira ou meia-entrada por lugar. Selecione **Revisar pedido** para conferir evento, data, setor, assentos e total simulado. Você pode voltar e editar a seleção. Se outro visitante reservar um dos lugares primeiro, o pedido inteiro é recusado e as cadeiras ainda livres continuam selecionadas.
3. Confirme como visitante ou com sua conta Google. No site conectado, o comprovante mostra o código de referência, o prazo e o tempo restante da reserva de 15 minutos. O servidor decide quando os lugares ficam livres.
4. Abra **Meus ingressos** e selecione **Ver comprovante** para imprimir o resumo ou voltar ao mapa do evento. Reservas encerradas continuam no histórico. O comprovante não tem validade para entrada.

### Sugestões personalizadas

Em **Sugerir lugares**, filtre por setor ou compare todos os setores. Ajuste a altura ou use a preferência salva no perfil. Sem uma altura informada, a busca usa a câmera padrão de 1,23 m. A ocupação atual é a referência inicial. A opção **Simular lotação máxima** preenche as cadeiras da simulação, mantendo a disponibilidade real na escolha.

A busca devolve até três alternativas sem repetir cadeiras. Considera primeiro a pior vista do grupo e depois o conjunto. Prioriza os lugares sem obstrução prevista, seguidos dos que têm visão parcial, centro encoberto ou bloqueio total pelos obstáculos da planta. Usa os mesmos pontos do palco e modelos de cabeças e ombros do 3D. Entre vistas semelhantes, favorece alinhamento com o palco, distância compatível com a largura e menor inclinação vertical. O preço é apresentado para comparação e não interfere na prioridade.

Para um grupo de 2 a 10 pessoas, altere **Quantidade** e preencha **Alturas do grupo**. A primeira pessoa começa com a altura do perfil, se houver. Cada altura aceita centímetros ou metros, de 90 a 240 cm. Um campo em branco usa a câmera padrão. Os nomes são opcionais. As alterações no grupo valem apenas para essa consulta e preservam a altura do perfil.

Para cada conjunto de cadeiras livres na mesma fileira e no mesmo setor, sem atravessar corredores, a busca compara a vista de cada pessoa em cada cadeira. O algoritmo húngaro distribui as pessoas priorizando reduzir os bloqueios mais graves, depois os demais e o custo geométrico. Em caso de alturas iguais, a ordem de preenchimento desempata. Em **Quem senta onde**, use **Ver 3D** e as setas para comparar as vistas individuais. A simulação estima o público pela ocupação ou lotação máxima. A estatura dos demais espectadores é simulada.

Ao conferir ou selecionar, a página consulta a disponibilidade novamente. Se houver mudanças, mostra novas alternativas. A aceitação preserva a modalidade de entrada dos assentos mantidos. O pedido e a revisão indicam a pessoa e a altura de cada cadeira atribuída. O comprovante mostra a distribuição por nome enquanto a página estiver aberta. Para guardá-la, imprima o comprovante antes de recarregar ou sair da conta. Os nomes e as alturas digitados para o grupo ficam na memória da página e não são enviados na reserva.

## Acessar reservas em outro dispositivo

1. Selecione **Entrar** no cabeçalho ou na revisão do pedido e escolha **Entrar com o Google**. A seleção de lugares é mantida. Confira a conta indicada antes de confirmar a simulação.
2. No outro dispositivo, use a mesma conta e abra **Meus ingressos**. O histórico inclui as reservas encerradas. Em um computador compartilhado, selecione as iniciais no cabeçalho e **Sair da conta** ao terminar.
3. Para trazer reservas feitas como visitante no site conectado, entre no navegador original. Em **Meus ingressos**, selecione **Trazer reservas deste navegador**, confira a conta e os pedidos e confirme a transferência. Faça isso apenas se todos os pedidos listados forem seus. A operação move até 50 pedidos por vez sem reiniciar os prazos. Se a lista mudar, reabra o histórico antes de confirmar novamente.

Quem escolhe **Confirmar como visitante** depende do armazenamento deste navegador para recuperar a reserva. Limpar os dados do site remove esse acesso. A versão HTML independente e a demonstração antiga sem API não enviam dados ao Firebase.

## Aparência

O primeiro acesso usa o tema escuro Estreia, mesmo em dispositivos configurados no modo claro. Use a chave de lua e sol no cabeçalho para alternar entre Estreia e o tema claro Jade. A preferência fica no navegador, em `viuticket.theme`, e vale para as abas abertas no mesmo endereço. Quando o armazenamento está bloqueado, a troca vale até recarregar a página.

## Visão 3D

Na página de lugares, selecione uma cadeira no mapa ou busque pelo código e toque em **Ver palco em 3D**. A busca permite ver o palco sem adicionar a cadeira ao pedido. Cada lugar no pedido também tem um atalho para sua própria vista. A aba **Visão 3D** abre a cadeira em destaque ou, sem destaque nem seleção, a vista geral.

Arraste a cena ou use as teclas de direção para olhar ao redor. Centralizar ou a tecla Home volta a apontar para o palco. As setas ao lado do código comparam as cadeiras do pedido quando há duas ou mais selecionadas e a câmera está em uma delas. Nas demais situações, percorrem os lugares livres. Em **Vista geral**, arraste para girar e inclinar a planta.

A vista é uma estimativa com base no mapa, nas alturas e nas estruturas cadastradas. Os alertas de obstrução aparecem junto à cena. É possível adicionar ou remover a cadeira sem sair do 3D. Só a confirmação do pedido cria uma reserva. Se outra pessoa ocupar o lugar durante a prévia, o botão passa a indicar **Indisponível**.

### Minha altura e público

Informe sua altura em pé entre 90 e 240 cm em **Minha conta → Minha altura** ou pelo botão de altura na vista da cadeira. Aceitamos centímetros ou metros com vírgula ou ponto. A câmera estima os olhos a 47 cm mais 44% da estatura acima do piso da fileira. A opção **Apagar altura e usar padrão** restaura a câmera a 1,23 m. Esse modelo não mede a postura de cada pessoa.

O visitante salva a preferência no navegador. Com Google, a API privada `GET /api/profile` e `POST /api/profile` consulta e grava apenas `heightCm` na coleção `viewHeights`, com o identificador derivado do titular da sessão autenticada. Enviar `null` exclui a preferência. A altura pessoal fica fora dos dados de disponibilidade, pedidos e relatórios.

Em **Ocupação atual**, as pessoas representam os lugares indisponíveis do mapa, inclusive os bloqueios dos eventos de demonstração. A seleção ainda não confirmada não altera a ocupação. Compare **Lotação máxima** e **Sem público** sem mudar o pedido. O modelo varia as alturas e as posturas de modo fixo por cadeira, sem consultar perfis de terceiros. Acima de mil lugares, a simulação do público considera a vizinhança da cadeira, até cerca de 14 unidades da planta.

A câmera individual e o aviso de estruturas na cena usam a altura escolhida. Os anéis do mapa, o painel e os pedidos continuam com a referência padrão da planta. O aviso de público considera interseções com cabeças e ombros entre a câmera e pontos do palco. Não é garantia de visibilidade e não bloqueia a reserva.

A cena usa uma malha tridimensional com teste de profundidade. Em dispositivos sem WebGL 2, o navegador renderiza a mesma geometria por software. O cenário e as medidas verticais são ilustrativos.

## Executar

Use Node.js 24 e pnpm 11.25.0 na raiz do projeto.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm start
```

Abra http://localhost:3000. Para desenvolvimento rápido, `pnpm start` executa a lógica da API e o armazenamento no mesmo processo do Miniflare. Os dados de D1 e R2 ficam em `.wrangler/dev`. Para testar uma disputa, abra dois perfis de navegador e tente confirmar a mesma cadeira.

Para testar a integração com o Firebase, use Java 25 ou superior e `pnpm run test:firebase`. O teste usa o projeto fictício `demo-viuticket`, Hosting na porta 5010, Functions em 5011, Firestore em 8086 e Authentication em 9099. O SDK conecta dois dispositivos à mesma conta fictícia, testa outra conta, verifica o isolamento do histórico, a transferência e a saída. Nenhum teste automatizado cria pedidos no projeto público.

## Firebase Authentication

O app ViuTicket Web usa o provedor Google no projeto oficial. O SDK carrega a configuração pública de `/__/firebase/init.json` e abre a janela do Google diretamente a partir do clique. Somente os domínios oficiais `viuticket-286d25af0e.web.app` e `viuticket-286d25af0e.firebaseapp.com` estão autorizados. Mantenha o endereço de suporte fora do repositório. Ele pode ser atualizado na [configuração da marca no Google Auth Platform](https://console.cloud.google.com/auth/branding?project=viuticket-286d25af0e).

O provedor já está ativado. O deploy normal da API ou do Hosting não altera as opções de login. Se precisar restaurar o provedor, use o [console de autenticação](https://console.firebase.google.com/project/viuticket-286d25af0e/authentication/providers) e confira as URLs de retorno `/__/auth/handler` nos dois domínios. O ícone de login vem do [pacote oficial do Google](https://developers.google.com/identity/branding-guidelines).

## Reservas compartilhadas

O site oficial usa o projeto `viuticket-286d25af0e`, com o plano Blaze, Cloud Functions de segunda geração e Firestore Standard em São Paulo (`southamerica-east1`). A simulação não cobra nem gera ingresso válido. Os pedidos da antiga demonstração local continuam no navegador de origem e não são enviados ao banco.

- Escolher a cadeira não a bloqueia. A confirmação ocupa todos os lugares do pedido por 15 minutos. O mapa consulta a disponibilidade ao ganhar foco, ao voltar a ficar visível e a cada 20 segundos com a aba ativa e sem diálogo aberto.
- O servidor confere o evento, a sessão, o tipo de ingresso, o limite de dez lugares e o preço em centavos. A confirmação sempre consulta o estado atual no Firestore. Se a mesma poltrona for pedida por duas sessões, uma recebe HTTP 201 e a outra recebe 409. Nenhuma cadeira da tentativa rejeitada fica ocupada.
- As ocupações ficam em blocos de 2.048 cadeiras. O primeiro usa o documento `events/{evento}` para preservar reservas existentes. Os demais ficam em `events/{evento}/blocks/{bloco}`. O relógio do servidor determina a expiração. A confirmação lê e atualiza somente os blocos do pedido e remove deles os prazos vencidos.
- A transação grava a ocupação e o pedido em `sessions/{hash}/orders/{id}`. Repetir um pedido idêntico na mesma sessão devolve o recibo original sem renovar o prazo. Alterar o pedido com o mesmo ID gera conflito. O histórico mostra os 50 pedidos mais recentes. O fim da reserva não apaga o pedido.
- `GET /api/layout` mantém por compatibilidade as coordenadas originais de `functions/catalog.js`, `GET /api/stage` entrega a foto e `GET /api/availability` devolve apenas pares de evento e cadeira. O pré-deploy copia `show.jpg` para o pacote da função. A API publicada não usa Cloudflare, D1, R2 nem chaves privadas.
- `GET /api/orders` e `POST /api/orders` aceitam um ID token do Firebase como Bearer. A função verifica o token com o Admin SDK e exige o provedor Google e e-mail verificado. O identificador do proprietário vem do UID validado pelo servidor. A coleção usa o hash de `firebase:` seguido do UID. Os pedidos não armazenam nome, e-mail ou token.
- Para visitantes, o Bearer continua sendo um UUID aleatório. O hash desse UUID conserva o acesso aos pedidos anteriores da sessão. `POST /api/orders/import` exige o token da conta, a sessão de origem e os IDs revisados. Uma transação valida a lista, grava os recibos na conta e remove os originais do histórico de visitante. O servidor nunca usa um UID ou e-mail informado no corpo do pedido para escolher a conta.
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

O login é opcional e a simulação admite meia-entrada sem comprovação. Antes de operar vendas reais, revise as regras de acesso, inclua proteção contra abuso, valide as regras comerciais e implemente pagamentos com confirmação pelo servidor, emissão de ingressos, cancelamento, exclusão de conta e política de retenção de dados.
