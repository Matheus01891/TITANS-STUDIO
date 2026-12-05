# TITANS STUDIO — loja digital e plataforma de entrega

> **Estado desta versão:** interface ampliada, páginas de produto, conta do cliente, painel administrativo, cupons e integração de pagamento preparada com Mercado Pago Checkout Pro (API de Orders) em ambiente de teste. **Ainda não está pronta para receber pagamentos reais**: a migração do Supabase e o webhook de teste precisam ser configurados e validados.

## Arquivos do projeto

- `index.html`: loja principal, catálogo, busca/filtros, carrinho e links para detalhes dos produtos.
- `produto.html`: página individual com descrição completa, funcionalidades, requisitos, compatibilidade, imagens e histórico de versões.
- `checkout.html`: resumo do pedido, quantidades, cupom validado no servidor, framework e redirecionamento ao Checkout Pro.
- `conta.html`: autenticação, histórico de pedidos, retorno de pagamento, retomada de checkout pendente e downloads protegidos.
- `admin.html`: gestão de produtos/arquivos/versões, imagens e conteúdo das páginas, cupons, equipe, auditoria e indicadores de vendas.
- `preview.html`: página de demonstração protegida por login do Discord e marca d'água por pedido.
- `api/preview.js`: gera o código individual de uso único e envia o link por DM.
- `api/support.js`: atende o widget com IA pelo servidor e revela o contato humano configurado quando necessário. A chave do modelo fica somente nas variáveis da Vercel.
- `api/preview-login.js`: valida o link e inicia o login oficial do Discord.
- `api/discord-callback.js`: confirma a conta Discord, consome o link e registra a abertura.
- `api/preview-access.js`: valida a sessão temporária da prévia.
- `titans-studio-logo.png`: logo utilizada na loja e na demonstração.
- `assets/formas-de-pagamento-titans.webp`: arte enviada pelo dono da loja com os métodos previstos de pagamento.

## Como funciona a entrega

Ao solicitar uma prévia, o site cria um código aleatório, de uso único, associado ao ID Discord e ao pedido. O código vence após 60 minutos se não for usado. O cliente precisa entrar na conta Discord correspondente àquele ID; só então o link é consumido e uma sessão temporária de até 20 minutos é criada. Recarregar funciona no mesmo navegador até a sessão expirar. O canal interno recebe o código do pedido e o nome/ID da conta Discord confirmada quando o acesso começa.

A página continua sendo uma demonstração visual temporária, não o script FiveM real. Atualize `preview.html` quando tiver a demonstração verdadeira. Não coloque o código-fonte real do script no navegador: qualquer conteúdo enviado ao navegador pode ser inspecionado ou copiado.

O webhook `DISCORD_WEBHOOK_URL` serve apenas para um aviso interno no canal da loja. Para mandar a prévia por DM ao cliente, use um bot da Titans Studio e peça o ID numérico do usuário. O bot deve poder abrir uma conversa com essa pessoa; se o Discord bloquear a DM, o site informará que não conseguiu entregar.

## Configurar na Vercel

Abra **Project → Settings → Environment Variables**. Adicione as variáveis necessárias ao ambiente **Production**. Deixe tokens e chaves como **Secret**.

### Armazenamento de códigos e sessões

Crie uma base Redis no Upstash e copie a URL REST e o token da base. O plano gratuito atual lista limites de 256 MB e 500 mil comandos mensais, suficientes para protótipo e baixo volume; confira os limites vigentes na conta. Configure na Vercel:

- `UPSTASH_REDIS_REST_URL` — URL REST do Upstash (**Secret**).
- `UPSTASH_REDIS_REST_TOKEN` — token de acesso do Upstash (**Secret**).
- `PREVIEW_URL` — endereço público de produção seguido de `/preview.html`, por exemplo `https://titans-studio.vercel.app/preview.html`.

Use o domínio que aparece em **Project → Settings → Domains** e que abre sem login da Vercel. Nunca use o endereço com identificador longo de uma implantação de prévia.

### Entregar por Discord

No Discord Developer Portal, use a aplicação do bot e configure o OAuth2. Adicione a URL de callback exata (`https://SEU-DOMINIO-VERCEL/api/discord-callback`) em OAuth2 → Redirects. Na Vercel, configure:

- `DISCORD_CLIENT_ID` — Application ID do app Discord.
- `DISCORD_CLIENT_SECRET` — segredo OAuth2 (**Secret**).
- `DISCORD_REDIRECT_URI` — URL exata registrada como redirect, terminando em `/api/discord-callback`.
- `DISCORD_BOT_TOKEN` — token do bot (**Secret**), para enviar a DM com o link.
- `DISCORD_WEBHOOK_URL` — webhook privado do canal da loja (**Secret**), para receber pedido e registro de quem abriu.

O cliente informa o ID numérico do Discord, permite a DM do bot e autentica a conta no Discord ao abrir o link. O login só pede a permissão `identify` para conferir a conta.

### Endereço de demonstração opcional

Configure `PREVIEW_URL` como o endereço de produção público da loja seguido de `/preview.html`, por exemplo `https://titans-studio.vercel.app/preview.html`. O link da mensagem usa a rota `/api/preview-login` no mesmo domínio.

Depois de alterar as variáveis, faça um novo deploy da Vercel. Nunca coloque webhook ou token no GitHub, no `index.html` ou em prints. Se algum segredo já apareceu em um print, revogue-o e crie outro antes de continuar.

## Limites da proteção

- O código individual só pode ser resgatado uma vez e apenas pela conta Discord associada. A sessão funciona por até 20 minutos no navegador que concluiu o login.
- A marca d'água mostra o código do pedido; o webhook interno associa esse código ao cliente/ID Discord. É um mecanismo de rastreio, não uma identificação garantida de quem fez uma captura.
- Sites não conseguem bloquear nem detectar de forma confiável capturas de tela feitas pelo sistema operacional, gravação externa ou outro dispositivo. A marca d'água ajuda a identificar de qual pedido veio uma imagem compartilhada.
- A API precisa das duas variáveis do Upstash. Sem elas, a loja não libera links desprotegidos.

## Loja, produtos, conta e pagamentos

- `api/products.js` entrega apenas produtos publicados e inclui os campos usados nas páginas individuais e notas de versão.
- `produto.html` mostra conteúdo cadastrado pela equipe. Compatibilidade, recursos, requisitos, licença, suporte, imagens e changelog devem ser preenchidos com informações verdadeiras no painel; campos vazios exibem avisos de conteúdo ainda não cadastrado.
- `checkout.html` consulta novamente o catálogo publicado, recalcula os preços no servidor, valida cupons e exige login antes de criar um pedido.
- `api/payment-create.js` cria pedido pendente e solicita uma Order ao Mercado Pago. O preço enviado pelo navegador não é confiado; produtos, valores e desconto são recalculados no servidor.
- `api/mercadopago-webhook.js` valida a assinatura do webhook e consulta a Order diretamente no Mercado Pago antes de atualizar o pedido local. A página de retorno do checkout não é considerada prova de pagamento.
- `conta.html` lista compras, descontos, framework escolhido, permite retomar checkout pendente e solicita downloads apenas para pedidos pagos/entregues.
- `admin.html` permite gerir catálogo e conteúdo detalhado dos produtos, arquivos privados, versões, cupons, equipe, auditoria e indicadores com base nos 100 pedidos mais recentes carregados.
- `MERCADO-PAGO-TESTE.md` contém o passo a passo para migração, webhook, variáveis e testes. Não ative produção antes de concluir todos os testes.

Os arquivos comerciais devem permanecer no bucket privado `titans-deliveries`, nunca no repositório GitHub público. A URL de download é assinada pelo servidor e só é criada após autenticação, verificação de propriedade do pedido e status `paid` ou `fulfilled`.

## Observações e conteúdo que ainda precisa ser preenchido

- O projeto está preparado para testar o Checkout Pro, mas não deve receber pagamentos reais até que a migração do banco, o segredo do webhook e os testes ponta a ponta estejam concluídos.
- O catálogo do Supabase precisa ser preenchido com os produtos, preços e arquivos reais. Cards que aparecem como demonstração na página inicial não são produtos cobrados pela API.
- A equipe deve cadastrar imagens próprias, descrição completa, recursos, requisitos, compatibilidade, instalação, termos de licença, suporte e notas de versão no painel. Não anuncie uma função ou compatibilidade antes de confirmá-la no script real.
- A prévia visual temporária de `preview.html` continua sendo uma demonstração e deve ser substituída por uma demonstração real antes de vender scripts como funcionais.
- O seletor de moeda pode mostrar valores estimados de referência; o checkout e a cobrança são em BRL, calculados no servidor. A estimativa de câmbio não altera o valor cobrado.
- O botão de suporte ainda depende das variáveis de API e do contato humano configurado; consulte a seção de suporte antes de divulgar atendimento automatizado.

## O que ainda precisa ser feito antes de vender

1. Executar `supabase/migrations/20261202_store_improvements.sql` no SQL Editor do Supabase.
2. Configurar no Preview da Vercel o Access Token de teste e, depois de publicar o Preview, o segredo de assinatura `MERCADOPAGO_WEBHOOK_SECRET` conforme `MERCADO-PAGO-TESTE.md`.
3. Confirmar também as variáveis Supabase (`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`) nos ambientes corretos da Vercel.
4. Cadastrar produtos reais, preços, imagens, compatibilidade, requisitos, licenças, termos e arquivos no Storage privado.
5. Testar ponta a ponta: criação de Order, webhook assinado, atualização de status, retorno, retomada de pagamento, cupom e download condicionado à confirmação.
6. Só depois configurar credenciais e webhook de produção e revisar políticas comerciais, fiscais, de suporte, reembolso e privacidade.

**Até completar essas etapas, mantenha as vendas reais desativadas.** O ambiente de teste não movimenta dinheiro real e o Access Token de teste não pode processar pagamentos reais.

O repositório GitHub atual é público. Não envie arquivos `.lua`/`.zip` do script real para ele; publique apenas os dados e imagens do produto. Mantenha o arquivo de entrega em armazenamento privado e libere-o após confirmação real do pagamento.

## Recursos de catálogo e operação

- Busca por nome/descrição, filtros de categoria e framework, ordenação por preço, favoritos locais e comparação de até três produtos.
- As páginas individuais usam `slug` e são acessadas pelos cards do catálogo. Conteúdo e mídia são editados no painel administrativo.
- Cupons são cadastrados no painel e recalculados pela API no momento da compra. Cupons antigos de demonstração não representam promoção ativa.
- A área do cliente permite consultar pedidos, descontos, framework escolhido, retomar um checkout que ainda está pendente e solicitar os downloads dos pedidos pagos/entregues.
- O painel exibe os 100 pedidos mais recentes carregados, com indicadores de faturamento confirmado, pedidos confirmados, pendências e clientes distintos nesse conjunto; não é um relatório contábil de todo o histórico.
- O checkout permite alterar quantidade e remover itens antes de pagar. O pagamento é concluído no ambiente seguro do Mercado Pago; os métodos disponíveis são os habilitados pelo Mercado Pago para a conta e o comprador.

As regras de licença, suporte, atualização, reembolso, compatibilidade e requisitos precisam ser substituídas pelos termos reais da TITANS STUDIO antes de publicar vendas.

## Ativar a IA de suporte e o atendente

Na Vercel, em **Settings → Environment Variables**, configure uma das opções abaixo. A chave do Google AI Studio deve ser usada como Gemini:

- `GEMINI_API_KEY` — chave do Google AI Studio (Gemini), marcada como Secret. Se esta variável existir, a rota usa Gemini primeiro. O modelo padrão é `gemini-3.8-flash`.
- `GEMINI_MODEL` — opcional; por padrão usa `gemini-3.8-flash`.

- `OPENAI_API_KEY` — alternativa para usar a OpenAI caso não configure `GEMINI_API_KEY`. A chave fica apenas no servidor e não deve ser colocada no HTML ou no GitHub. A IA usa a Responses API e o modelo padrão `gpt-6-luna`; o uso da API pode gerar cobrança por tokens e é separado da assinatura do ChatGPT.
- `SUPPORT_CONTACT_URL` — link de convite/canal do Discord ou endereço `mailto:` para atendimento humano. Use um link de atendimento que seus clientes possam abrir; não use `DISCORD_WEBHOOK_URL` nem token do bot.
- `OPENAI_MODEL` — opcional; por padrão usa `gpt-6-luna` quando estiver usando OpenAI.

A rota limita cada IP a 18 perguntas por hora e o site a 120 perguntas por dia usando o Upstash Redis que já protege as prévias. Ela guarda no Redis uma chave derivada do IP para aplicar esse limite. O texto da dúvida e o histórico recente são enviados à API de IA para formular a resposta; o widget avisa o cliente para não enviar senhas nem dados de pagamento.

Chamadas Gemini que retornam erro temporário (429/5xx) ou timeout recebem uma nova tentativa curta. A função de suporte pode executar por até 30 segundos na Vercel para completar essa repetição.

Se a IA não encontrar uma resposta confirmada — por exemplo, compatibilidade ou política ainda não definida — ela identifica que precisa de atendimento e o widget mostra o link `SUPPORT_CONTACT_URL`. Se a chave da IA estiver ausente, aparece uma resposta de configuração e o link humano continua disponível quando configurado. Depois de adicionar as variáveis, faça um novo deploy da Vercel.

O cartão de suporte requer chave válida da API. Confira o preço vigente antes de ativar: a API é cobrada por uso, separadamente do ChatGPT.


## Conta do cliente, painel e produtos privados

- `conta.html`: login por e-mail/Discord, histórico dos pedidos, retomada de pagamentos pendentes e downloads protegidos depois da aprovação.
- `admin.html`: painel com funções separadas de dono, editor e suporte; permite cadastrar scripts, registrar versões/changelogs e consultar auditoria. Somente o dono atribui perfis.
- `supabase/schema.sql`: tabelas, funções por perfil, grants e políticas RLS. Execute o arquivo completo no SQL Editor antes de usar as novas funções.
- `supabase/email-templates/`: modelos formais e localizados da TITANS STUDIO para confirmação de cadastro e login por link. Os modelos precisam ser colados no painel Supabase; SMTP personalizado é necessário para trocar o remetente “Supabase Auth”.
- A interface de conta e painel segue o idioma guardado no site: português do Brasil, português de Portugal, inglês ou alemão. No cadastro, o idioma é enviado ao Supabase como `user_metadata.language` para o modelo de e-mail selecionar o texto adequado.
- `SETUP-CONTAS.md`: instruções para configurar perfis, changelog, modelos de e-mail, Supabase, Discord e Vercel.
- `api/public-config.js` e `api/products.js`: configuração pública segura e catálogo publicado. `api/download.js` valida sessão e pedido pago antes de entregar link assinado temporário.
- Os `.lua`/`.zip` do produto ficam em Storage privado, nunca no repositório público.
- Com Supabase configurado, o checkout exige uma conta e retoma o carrinho após o login. A integração de teste com Mercado Pago está descrita acima e em `MERCADO-PAGO-TESTE.md`; não marque a venda como ativa antes de testar webhook e download.
- As DMs da prévia Discord agora usam embed TITANS STUDIO com resumo, código individual, aviso de uso único/expiração e botão de acesso.

## Pós-pagamento, acompanhamento e e-mails

- Depois de criar um pedido no Checkout Pro, o comprador retorna a `pedido.html` com o código do pedido.
- A página consulta o estado real no banco por meio de uma sessão autenticada e mostra downloads somente quando o status é `paid` ou `fulfilled`.
- O histórico completo de pedidos fica em `conta.html`.
- Para ativar os e-mails automáticos de confirmação, siga `CONFIGURAR-EMAIL-PEDIDOS.md` e execute a migration `supabase/migrations/20261202_order_email_delivery.sql`.


## Correções 2026-12-04 (branch `correcoes-titans`)

Análise da loja em 04/12/2026 e correções aplicadas nesta branch (aguardando revisão em PR):

- **Catálogo:** busca agora ignora acentos e os filtros de categoria são montados a partir das categorias reais vindas do Supabase (antes os botões fixos Gestão/Utilidades não batiam com as categorias do banco). A barra de busca/filtros/ordenação voltou a aparecer (estava escondida pelo CSS do layout).
- **Produtos de teste escondidos (trava temporária):** os slugs `produto-teste`, `scirpt-da-cidade` e `1-script-de-consecionaria` são filtrados no catálogo, na página do produto e no checkout. Os dados **não** foram apagados. **Correção definitiva:** despublicar esses 3 produtos no painel administrativo (`admin.html`) / Supabase — depois disso a trava pode ser removida do código.
- **Licença digital = 1 por compra:** não dá mais para aumentar a quantidade no carrinho, no checkout, na página do produto nem no kit.
- **Carrinho vazio:** o botão "Revisar pedido" fica escondido até haver item.
- **Versão:** exibição limpa para `1.0.0` (qualquer valor estranho vindo do banco é normalizado na tela; conferir o campo `current_version` dos produtos no painel).
- **Termos e Privacidade:** criados `termos.html` e `privacidade.html` (rascunhos) e linkados no rodapé, no checkout, na conta e nas páginas de produto. Os textos de licença/suporte/reembolso que eram instruções internas ("Explique...", "Informe...") foram substituídos por resumos com regras padrão (licença pessoal e intransferível, suporte em até 24h úteis, reembolso em até 7 dias).
- **Textos:** títulos "EM DESTAQUE"/"MAIS RECENTES"/"DÚVIDAS COMUNS" não perdem mais a primeira letra; seção de novidades e galeria sem instruções internas; suporte não promete mais atendimento humano inexistente; aba "Criar conta" com subtítulo próprio.

### Regras padrão aplicadas em 05/12/2026 (o dono pode mudar qualquer uma depois)
1. Produtos reais (nome, descrição, preço, imagens, framework, requisitos, licença por produto) e despublicação dos 3 produtos de teste no painel.
2. Licença: pessoal e intransferível, 1 servidor/cidade por compra.
3. Suporte: assistente virtual + botão Suporte Titans, primeira resposta em até 24h úteis, orientações de instalação incluídas.
4. Reembolso: até 7 dias após a compra, se o arquivo não tiver sido baixado ou em caso de defeito comprovado; análise em até 5 dias úteis.
5. Atualizações: gratuitas enquanto o produto estiver à venda, avisadas na conta e na seção Novidades.
6. Contato e dados da loja: nenhum CNPJ, endereço ou e-mail foi inventado — o contato é pelo botão Suporte Titans no site; foro do domicílio do consumidor.
7. Mercado Pago: concluir a homologação e os testes ponta a ponta (fora do escopo desta branch — nenhuma credencial foi alterada).

### Não corrigido via repositório (dados no Supabase, editar no painel administrativo)
- Nomes/descrições dos produtos de teste ("SCIRPT DA CIDADE", "CONSECIONARIA", descrição aleatória "ASVFGKHASGFLKUJAS" e o requisito "desabilitar windows defender") — vivem no banco, não no GitHub. Corrigir ou despublicar os produtos no painel; o requisito de desabilitar o Windows Defender deve ser removido.
- Imagens quebradas dos produtos e galeria vazia — cadastrar `image_url` e `gallery_urls` reais no painel.

## Tema de loja digital geral — 05/12/2026 (branch a criar a partir da main pós-PR #2)

A loja deixou de falar só de FiveM e passou a se apresentar como **loja digital geral** — FiveM, Steam Keys, Jogos, Redes Sociais e Aplicativos — mantendo o nome Titans Studio e a identidade visual preto/vermelho. O FiveM continua como **uma** das categorias, com todo o conteúdo FiveM existente preservado.

### O que mudou
- **`index.html` (home):** faixa promocional visível e genérica (sem prometer cashback ou desconto inexistente); hero genérico ("Tudo digital em um só lugar"); menu "Scripts" virou "Catálogo"; nova seção de cards de categorias (FiveM, Steam Keys, Jogos, Redes Sociais, Aplicativos) que rola até o catálogo e tenta ativar o filtro correspondente, se ele existir no banco; seção "Por que escolher a Titans" (antes oculta) com 4 cartões — entrega digital, garantia de 7 dias, pagamento seguro e suporte; seção "Ofertas" criada mas **oculta** (`hidden`) até haver um produto real com desconto; catálogo agora mostra a categoria real de cada produto; FAQ e "Antes de finalizar" com regras por tipo de produto; rodapé genérico. Textos atualizados também nas cópias de idioma (EN, PT-BR, PT-PT) e nos arrays de FAQ/políticas.
- **`produto.html`:** migalha "Scripts" virou "Catálogo"; eyebrow genérico; aviso de entrega por tipo de produto; painéis "Instalação e ativação" e "Licença, entrega e suporte"; novos painéis **O que você recebe / Como funciona (3 passos) / Importante**, preenchidos por JavaScript a partir da categoria do produto (script FiveM, key, serviço ou genérico), com fallback genérico quando a categoria não é reconhecida. Fluxo de carrinho/checkout inalterado.
- **`checkout.html`:** textos genéricos; campo de framework agora diz "(só para scripts FiveM)" e tem a opção "Não se aplica" como padrão.
- **`index.html` (modal de pagamento) e `checkout.html`:** opção "Não se aplica — key, assinatura ou serviço" no campo de framework. **Atenção:** `api/payment-create.js` (não alterado nesta mudança) só aceita `ESX`, `QBCore` ou `Outro/independente` e devolve erro 400 para outros valores. Por isso, quando o cliente escolhe "Não se aplica", o navegador envia `Outro/independente` à API — o fluxo de checkout continua funcionando. Para registrar o valor correto no pedido, a API precisa passar a aceitar `Não se aplica` numa próxima alteração de backend (ver pendências abaixo).
- **`termos.html` e `privacidade.html`:** regras por tipo de produto — script FiveM (licença 1 servidor, pessoal e intransferível), key (sem reembolso após ativação/resgate), serviço/redes sociais (entrega por @/link, sem garantia de permanência, reembolso só se não entregue). Padrões mantidos: suporte pelo botão Suporte Titans, primeira resposta em até 24h úteis, reembolso em até 7 dias quando aplicável, análise em até 5 dias úteis. Nenhum CNPJ, e-mail, telefone ou link foi inventado; nenhum marcador `[PREENCHER]` e nenhum aviso interno visível ao visitante.
- **Não criado nesta fase:** programa de afiliados e cashback ficam para depois; não há produtos, preços, avaliações, números de clientes/pedidos ou selos inventados. A prévia por Discord (`preview.html`) continua sendo um recurso de scripts FiveM e não foi alterada.

### Pendências (o dono precisa fornecer / decidir)
1. **Produtos reais por categoria** no painel/Supabase: cadastrar produtos de Steam Keys, Jogos, Redes Sociais e Aplicativos com nome, descrição, preço, imagem, categoria e — para scripts — framework e requisitos. Sem produtos reais, as categorias novas aparecem nos cards, mas o catálogo só mostra os itens publicados.
2. **Fornecedor de keys:** definir de onde vêm as keys (fornecedor, revenda autorizada) e conferir plataforma/região de cada key antes de publicar. Não publicar keys de origem duvidosa nem preços abaixo do custo de mercado sem confirmar a origem.
3. **Serviços de redes sociais:** definir como é feita a entrega (qual @/link pedir, prazo) e avisar que não há garantia de permanência dos seguidores/curtidas.
4. **Backend (fora desta mudança):** `api/payment-create.js` aceitar o valor `Não se aplica` no framework (hoje o navegador envia `Outro/independente` como paliativo); e a entrega de keys/serviços (exibir a key na conta, confirmar a execução do serviço) quando os primeiros produtos desses tipos forem vendidos.
5. **Seção Ofertas:** só exibir quando houver um produto real com desconto (remover o `hidden` da seção `#ofertas` e preencher a grade).
6. **Avaliações:** a home não tem seção de avaliações — só criar quando houver avaliações reais de clientes.
7. **Tradução dos cards de categoria:** os 5 cards de categorias estão em pt-BR em todos os idiomas; traduzir quando a loja tiver as categorias publicadas.
8. **Despublicar os 3 produtos de teste** no painel (pendência antiga, ainda válida) e corrigir os dados deles no banco.
