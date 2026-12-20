# ViuTicket

Demonstração de bilheteria com 240 lugares, seleção 2D e vista 3D estimada. A planta, os eventos de 2027 e os preços são fictícios. A confirmação de pedido simula uma compra. Não há cobrança nem emissão de ingressos válidos.

## Aparência

O primeiro acesso usa o tema escuro Estreia, mesmo em dispositivos configurados no modo claro. Use a chave de lua e sol no cabeçalho para alternar entre Estreia e o tema claro Jade. A preferência fica no navegador, em `viuticket.theme`, e vale para as abas abertas no mesmo endereço. Quando o armazenamento está bloqueado, a troca vale até recarregar a página.

## Executar

Use Node.js 24 e pnpm 11.25.0 na raiz do projeto.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm start
```

Abra http://localhost:3000. O comando compila a interface, inicia o Worker em Miniflare e inicializa D1 e R2 em `.wrangler/dev`. A API fica em `/api`. Os testes usam armazenamento isolado. Para testar uma disputa, abra dois perfis de navegador e tente confirmar a mesma cadeira.

## Dados

| Componente | Função |
| --- | --- |
| Firebase Hosting | Entrega a página, os estilos, scripts, fontes e uma imagem de reserva a partir de `dist/`. |
| Cloudflare Worker | Valida as entradas, calcula o total em centavos e atende a API. |
| D1 | Guarda os pedidos e os lugares temporariamente ocupados. O lote atômico e a chave única por evento e cadeira impedem confirmações simultâneas. |
| R2 | Guarda a planta em JSON e a imagem do palco. O Worker só expõe esses dois objetos do bucket. |
| Navegador | Armazena o identificador aleatório da sessão no modo conectado. O D1 recebe apenas seu hash. |

A fonte da planta é `catalog.js`. Para atualizar a arquitetura do local, ajuste as coordenadas e a elevação usada pela câmera em `main.js`. Atualize a versão das chaves de mídia em `catalog.js` quando substituir os objetos publicados.

O cliente envia até dez lugares por simulação. A API valida a modalidade e ignora o preço informado pelo navegador. Cada confirmação ocupa os lugares por 15 minutos. A consulta de disponibilidade ignora ocupações vencidas, e o próximo pedido limpa esses registros. O histórico permanece na tabela de pedidos e mostra até 50 registros da sessão. Limpar os dados do navegador remove o acesso ao histórico.

## Publicação

Valide a compilação do Worker e da interface antes de publicar.

```sh
pnpm run publicar --dry-run
```

Em um terminal interativo, autentique as CLIs nas contas que receberão o projeto. Na Cloudflare, habilite o R2 e um endereço workers.dev na conta de destino. Verifique as condições de cobrança dos provedores antes de criar recursos.

```sh
pnpm dlx firebase-tools@latest login
pnpm dlx firebase-tools@latest projects:list
pnpm exec wrangler login
pnpm exec wrangler whoami
```

Em uma sessão remota, o Firebase também aceita `pnpm dlx firebase-tools@latest login --no-localhost`. Mantenha as credenciais e os códigos de login fora do Git e do chat.

Na primeira publicação, use um projeto Firebase dedicado à ViuTicket. Se os recursos da Cloudflare ainda não existirem, crie-os uma vez na conta de destino e anote o UUID do D1.

```sh
pnpm exec wrangler d1 create vibra-ingressos --no-update-config
pnpm exec wrangler r2 bucket create vibra-ingressos-media
```

Substitua os dois argumentos abaixo pelo ID do projeto Firebase e pelo UUID do D1. O comando atualiza o Worker `vibra-ingressos-api`, os objetos do bucket e o site padrão do projeto Firebase indicado. Confira os nomes para evitar substituir outra aplicação.

```sh
pnpm run publicar ID_DO_FIREBASE UUID_DO_D1
```

O script aplica as migrações, envia a planta e a imagem para o R2 e publica o Worker. Consulta as três rotas de leitura antes de compilar a interface com a URL da API e publicar no Firebase Hosting. Se a verificação falhar, o Hosting anterior continua ativo. As mudanças já feitas na Cloudflare permanecem. O script configura CORS para os dois domínios padrão do Firebase.

## Versão independente

`pnpm dev` abre a interface com Vite. Sem `VITE_API_URL`, os pedidos ficam somente no navegador. Para gerar o HTML independente `ViuTicket.html` incluído no ZIP, execute os comandos sem essa variável.

```sh
pnpm build
python3 export.py
```

O modo independente usa uma cópia da planta e da imagem. A foto de demonstração é do [Unsplash](https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3).

## Limites para vendas reais

O modelo atual usa sessões anônimas e admite meia-entrada sem comprovação. Para operar vendas reais, implemente autenticação, proteção contra abuso, validação das regras comerciais, pagamentos com confirmação pelo servidor, emissão de ingressos, cancelamento e política de retenção de dados.
