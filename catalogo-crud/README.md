# VidaMix Studio

Plataforma local para organizar produtos e criar artes comerciais em Stories,
Feed, vídeos para TV Indoor, páginas A4 e precificadores para impressão. Sua estrutura permite incluir novos formatos, documentos
de frente e verso, exportações e integrações de publicação sem concentrar toda
a lógica em uma única página ou arquivo.

Para medir usuários simultâneos na hospedagem, consulte
[Testes de carga](docs/load-testing.md). O roteiro usa `scripts/load-test.js`
com k6 em uma máquina externa e inclui catálogo, Stories, Feed e imagens.

## Menus dos editores

Stories, Feed, TV Indoor, Panfleto e Precificador têm menu esquerdo retrátil
em telas acima de 900 px. Os botões ao lado da prévia abrem um painel de cada vez;
o próprio botão, o X ou Escape fecham o menu e devolvem o espaço para a arte.
A4 e Precificador também oferecem a configuração da página nesse menu.
Seleções, buscas e valores são preservados ao alternar painéis. Em telas menores,
cada formato mantém seus controles móveis. Validação no navegador:
`node scripts/a4-browser-check.mjs --sidebars`.

## Salvamento automático das artes

Stories, Feed, TV Indoor, A4 e Precificador mantêm rascunhos independentes no `localStorage`
do navegador, com produtos, preços e fundo. As alterações são salvas durante
a edição e restauradas ao atualizar ou voltar ao formato. Também são mantidos
a composição, os preços de/por, o texto livre e, na TV, a ordem e a duração dos itens.
Links com outro produto ou seleção da campanha iniciam uma nova seleção;
atualizar o mesmo link preserva as edições. Os rascunhos ficam neste navegador
e são perdidos se seus dados locais forem apagados.

## Páginas e conversão entre formatos

Stories, Feed, Panfleto e Precificador organizam a arte em páginas. A barra
discreta sob a prévia mostra a página atual (por exemplo, **2 / 5**) e permite
voltar/avançar, criar uma **Nova página** (com o mesmo fundo, validade e textos
da página atual, sem produtos), **Duplicar** e **Excluir** (com confirmação quando
a página tem produtos). Clicar no contador abre a lista de páginas, para ir direto
a uma delas ou mudar a página de posição. São até 60 páginas por formato, salvas
no rascunho deste navegador; em Stories e Feed as posições ajustadas na arte também
são mantidas. No A4 e no Precificador, **Baixar PDF** e **Imprimir** incluem todas
as páginas com produtos; o PNG exporta a página atual. Stories e Feed exportam a
página em edição.

**Converter** (na mesma barra, também na TV Indoor) leva todos os produtos para
outro formato com preços De/Por, nome na etiqueta e validade, abrindo o destino na
primeira página. As páginas são criadas conforme a capacidade do destino: 1 produto
por página em Stories e Feed (entre eles, composições de 2 produtos e combos são
mantidas), 20 no A4 e 6 no Precificador. Os limites são informados antes de confirmar:
a TV Indoor comporta 5 produtos, e produtos sem foto ficam fora dos formatos que
usam a imagem. O fundo é escolhido novamente, porque cada formato tem sua biblioteca.
A conversão substitui a arte em edição no formato de destino, o que também é avisado.
Links do catálogo ou da campanha com outro produto iniciam uma nova arte, como antes;
lotes da campanha em Stories/Feed não têm páginas.
Validação: `npm run test:artwork-drafts`.

## Artes criadas por usuário

A tela `/artes-criadas`, disponível no menu para clientes e administradores,
guarda as 5 últimas exportações PNG/MP4/PDF de cada conta, com prévia ou abertura do documento e download.
O histórico fica no SQLite do servidor (`created_artworks`), inclusive os arquivos,
e continua disponível ao trocar de navegador ou reiniciar a aplicação.
A tabela é criada automaticamente na inicialização. Inclua o banco nos backups.

Stories, Feed, TV Indoor, A4 e Precificador salvam ao exportar; baixar novamente pelo histórico
não cria outra entrada. Lotes da campanha salvam os últimos 5 PNGs individuais
após concluir o ZIP. A sexta arte remove a mais antiga da mesma conta, em uma
transação. Não há importação retroativa das exportações anteriores à feature.
Cada arquivo pode ter até 100 MB; falhas de salvamento são informadas no editor
e não impedem o download local. Rascunhos de edição continuam independentes.

Validação: `npm run test:created-artworks` e os testes HTTP em `npm run test:auth`.

## Login e permissões

### Panfleto

O formato `/artes/a4` está disponível para clientes e administradores na central,
no menu, no catálogo e na busca por código de barras. Aceita de 1 a 20 produtos
com preços De/Por opcionais, ordem ajustável, nome curto, título e rodapé/validade.
Os layouts **Vitrine**, **Grande destaque**, **Dupla de impacto** e **Faixas**
distribuem automaticamente os produtos na mesma folha. O botão abaixo da
configuração da página alterna entre um panfleto A4 retrato e dois panfletos
duplicados lado a lado em uma folha A4 paisagem. Essa escolha é salva por página
e vale para a prévia, o PNG, o PDF e a impressão.

Somente fundos de Feed são oferecidos no A4 e usam os arquivos originais: faixas superiores e inferiores
são encaixadas proporcionalmente, preservando os dizeres da campanha e deixando o
centro branco. Há também fundo suave e visual econômico sem fundo de campanha.
Não são necessários uploads ou novos backgrounds específicos para A4.

A exportação gera PDF de uma página com tamanho físico de 210 × 297 mm ou PNG
de 2480 × 3508 pixels com densidade de 300 dpi. Ambos têm margem interna de 7 mm.
O PDF incorpora a composição rasterizada; a nitidez dos elementos depende também
da resolução das imagens de origem. Na impressão, usar papel A4, escala de 100%
e desativar cabeçalhos/rodapés do navegador. O rascunho é recuperado ao reabrir o editor.
Validação: `npm run test:a4`; conferência visual com `node scripts/a4-browser-check.mjs`.

### Precificador

Em `/artes/precificador`, clientes e administradores montam até 6 etiquetas para
o PDV em uma folha A4 (2 colunas × 3 linhas). **Paisagem** é o padrão de novas
folhas, com etiquetas de 139,5 × 62,7 mm, nome/foto à esquerda e preço à direita.
O seletor também oferece **Retrato**, com etiquetas de 96 × 91,7 mm.
Ambos têm margem externa de 7 mm, intervalo de 4 mm e contorno pontilhado
para recorte. Com menos produtos, as posições restantes ficam em branco.

O padrão é somente texto, inclusive para produtos sem foto. O checkbox
**Incluir imagens dos produtos** adiciona as fotos disponíveis e preserva texto
nos itens sem imagem. Nome curto, preços De/Por, chamada, validade e ordem são editáveis.
Cada produto tem seu próprio **Tipo de oferta**. Em **Preço / De e Por**, um preço
Por menor que o De gera automaticamente um badge de desconto (por exemplo,
De R$ 40,00 por R$ 10,00 → **75% OFF**), com até duas casas decimais.
Em **Unidades na oferta**, os campos **Pague** e **Leve** aceitam inteiros de 1 a 99,
com Leve maior que Pague. O **Total da oferta** é opcional e se refere a todas as
unidades levadas; sem ele, a etiqueta destaca apenas a chamada Pague / Leve.
O total é independente dos preços De/Por, que são preservados ao alternar o tipo.
Tipos e quantidades são salvos no rascunho; quantidades inválidas bloqueiam a exportação.
O Precificador usa temas próprios, armazenados em `camas-precificador/`; fundos
de Feed e Stories não são importados nem adaptados para as etiquetas. Importe-os
em **Estúdio de temas → Precificador** (`/backgrounds`). O tema é encaixado
inteiro, sem recorte automático; mantenha áreas livres para nome, preços e validade.
Para usar ambas as orientações, cadastre temas separados: 1400 × 630 px para
paisagem ou 960 × 920 px para retrato. Configure `PRECIFICADOR_BACKGROUNDS_ROOT`
para usar outra pasta persistente.

O formato compartilha a exportação A4 em PDF/PNG a 300 dpi, impressão em escala
de 100% e histórico de artes, com rascunho próprio que mantém a orientação e a opção de imagens.
O PNG mede 3508 × 2480 pixels em paisagem ou 2480 × 3508 em retrato;
o PDF e a impressão seguem o tamanho físico e a orientação escolhida.
Há atalhos na central, no menu, no catálogo e na busca por código de barras.
Validação: `npm run test:precificador` e `node scripts/a4-browser-check.mjs --precificador`.

### Solicitações de cadastro de produtos

Clientes encontram **Solicitar produto** no catálogo e **Solicitações** no menu.
Em `/solicitacoes-produtos`, podem enviar nome, EAN, apresentação, fabricante,
categoria, grupo, princípio ativo, observações e uma foto de até 10 MB.
Nenhum campo individual é obrigatório: basta uma informação ou uma foto.
Os pedidos ficam pendentes e cada cliente acompanha apenas os próprios pedidos,
com o status e a mensagem deixada pelo administrador.

Na mesma tela, administradores veem todos os pedidos, inicialmente filtrados
por pendentes, com solicitante, dados originais, foto e data. **Analisar pedido**
permite completar/corrigir os dados e **Aprovar e cadastrar produto**. O nome é
obrigatório na aprovação; EAN, quando preenchido, deve ter de 8 a 14 dígitos e
não pode já existir no catálogo. Fabricantes novos são cadastrados na aprovação.
O produto é criado como ativo, com a foto enviada, e pode ser editado depois no
catálogo. Também é possível cancelar o pedido, com uma mensagem opcional ao cliente.
Aprovações e cancelamentos são definitivos; uma solicitação não gera dois produtos.

Os pedidos e fotos ficam na tabela SQLite `product_requests`, criada
automaticamente ao iniciar o servidor, sem alterar o MySQL. Na aprovação, uma
cópia da foto é gravada em `IMAGES_ROOT/imagens/`. Inclua o SQLite e as imagens
nos backups. A API `/api/product-requests` aplica login, CSRF nas escritas e
isolamento por cliente; somente administradores podem usar `/:id/approve` e
`/:id/cancel`. A aprovação grava o produto e a decisão na mesma transação.
Validação: `npm run test:product-requests`, também incluído em `npm run verify`.

### Acesso ao sistema

O acesso à aplicação exige login em `/login`, usando o e-mail e a senha já
cadastrados na tabela MySQL `cliente`. O Studio não altera credenciais. O usuário
pode editar endereço, horários e redes sociais da própria loja em `/conta/loja`;
esses cinco campos ficam na tabela `cliente` após aplicar
`database/migrations/2026-12-16-store-profile.sql`. A conta precisa ter `ativo = 1`, `deleted = 0` ou `NULL`,
e `role` igual a `admin` ou `cliente`; outros perfis são bloqueados. E-mails
duplicados, depois de remover espaços nas extremidades e ignorar maiúsculas,
não permitem login até serem corrigidos na base de origem.

| Perfil | Permissões |
| --- | --- |
| `admin` | Todas as telas e funcionalidades, incluindo gestão do catálogo, campanhas e backgrounds |
| `cliente` | Criar artes de Stories, Feed, TV Indoor, A4 e Precificador, consultar o catálogo e editar os dados da própria loja; sem adicionar, editar ou excluir produtos |

Após entrar, o administrador abre a central e o cliente abre `/catalogo`.
O cliente que acessar `/` também é redirecionado ao catálogo. As permissões são
verificadas no servidor para páginas, aliases `.html` e API; ocultar os botões
na interface não é a única proteção.

O usuário MySQL da aplicação precisa de permissões `SELECT` e `UPDATE` na tabela
`cliente` para que o formulário da loja funcione. A migração SQL adiciona as
colunas de perfil; execute-a uma vez antes de disponibilizar a atualização de
dados da loja.

As senhas legadas MD5-crypt (`$1$`) são verificadas de forma compatível, e bcrypt
(`$2a$`, `$2b$`, `$2y$`) também é aceito. Senhas em texto puro ou formatos
desconhecidos não autenticam. Não há migração automática das senhas no MySQL.
As sessões duram oito horas e ficam no SQLite da aplicação, por padrão
`data/catalogo.sqlite`. O cookie é `HttpOnly` e `SameSite=Lax`, com `Secure`
por padrão em produção. **Sair** revoga a sessão no servidor; alteração de
senha, inativação, exclusão lógica ou perfil inválido revogam a sessão na
próxima requisição. As operações de escrita exigem proteção CSRF, e tentativas
de login são limitadas por conta e endereço de origem.

O login é obrigatório em todos os ambientes. `APP_AUTH_ENABLED` não tem efeito
e a antiga autenticação HTTP Basic foi removida. Para conectividade pública,
use `GET /login`; `/api/health` exige uma sessão válida.

## Identidade visual


A identidade compartilhada está em `public/brand.css`: Poppins, azul `#084F98`,
vermelho `#F21E26`, superfícies claras e tokens de bordas, cantos e sombras.
O cabeçalho das telas internas, inclusive a página offline, usa `data-app-header`.
`public/js/app-shell.js` centraliza os destinos, a indicação da página atual e
o menu compacto; `public/app-shell.css` define logo, altura e espaçamentos.
O login reutiliza os estilos e o botão de tema, sem a navegação autenticada.
Stories e Feed mantêm suas ferramentas e exportações na barra abaixo do cabeçalho.
As páginas carregam essa base antes dos estilos de cada tela; o tour também
usa os mesmos tokens. A fonte é servida localmente por `public/fonts/`, com sua
licença SIL, sem depender do Google Fonts em tempo de execução.
O tema da interface é independente da composição e das fontes das artes exportadas.
O botão de sol/lua no cabeçalho alterna entre os modos claro e escuro. Sem uma
preferência salva, o app acompanha o tema do sistema. A escolha é guardada neste
navegador e sincronizada entre abas. `public/js/theme.js` aplica o tema antes do
primeiro conteúdo; `public/theme.css` cobre também os modais mobile, tour e tela
offline. Imagens e exportações PNG/MP4 conservam suas cores. Execute
`npm run test:theme` para verificar preferência, sincronização e inicialização.

## Instalar como aplicativo (PWA)

O VidaMix Studio pode ser instalado em modo **standalone**, com janela própria,
nome e ícone. Acesse por **HTTPS** em produção (ou `localhost` em desenvolvimento).
Na central, clique em **Instalar aplicativo** quando o navegador disponibilizar
a instalação, ou use a opção de instalar no menu do navegador. No iPhone/iPad,
abra no Safari e use **Compartilhar > Adicionar à Tela de Início**.
O botão deixa de aparecer dentro do aplicativo instalado.

O logotipo horizontal fornecido na raiz aparece nos cabeçalhos de todas as telas.
Os ícones de 192 e 512 pixels, o ícone adaptável (maskable) e o ícone Apple de
180 pixels derivam de `logo pwa icon.png`, com proporção preservada e fundo branco.
Os arquivos prontos ficam em `public/branding/` e `public/pwa-icons/`; não há etapa
de geração obrigatória no servidor. Para regenerá-los no Windows, execute
`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/generate-pwa-icons.ps1`.

`public/manifest.json` define o modo standalone e a abertura na central.
Todas as telas e seus aliases carregam o manifesto e `public/js/pwa.js`.
A abertura animada está em `public/js/pwa-launch.js` e `public/pwa.css`.
Ela aparece na entrada do app instalado (inclusive no iOS), sem repetir em links
internos, recargas ou retorno pelo histórico. A apresentação leva cerca de 1,8 s,
respeita movimento reduzido e pode ser encerrada por toque ou teclado.
Para visualizar no navegador, abra `/?abertura=1`. A animação é exibida dentro
do app; a tela nativa anterior à página continua sendo controlada pelo sistema.
O manifesto, os ícones e os recursos públicos da tela de login aceitam GET/HEAD
sem autenticação. As páginas internas e a API exigem sessão; abrir o aplicativo
sem sessão leva ao login. Após autenticar, cada perfil recebe sua navegação.
O manifesto `.webmanifest` permanece disponível para compatibilidade, com o
mesmo conteúdo do `.json` (verificado pelos testes).

Os ícones usam `/pwa-icons/` porque `/icons/` pode ser um alias do Apache/Plesk.
O PNG Apple também está na raiz de `public/` como `apple-touch-icon.png` e
`apple-touch-icon-precomposed.png`. A extensão `.json` evita depender de um
tipo MIME adicional no proxy. Após publicar, execute
`npm run check:pwa -- https://vidamix.vidafarmacias.com.br` para conferir os
arquivos efetivamente entregues pela hospedagem, incluindo MIME, status HTTP
e dimensões dos ícones. Se houver um atalho antigo sem ícone no iPhone,
remova-o e adicione novamente pelo Safari depois de atualizar a publicação.

O service worker em `public/sw.js` mantém apenas uma tela de falta de conexão
e seus recursos visuais. **Catálogo, edição e consulta de produtos precisam de
conexão com o servidor**; dados da API, páginas da aplicação e imagens de produtos
não são armazenados pelo service worker. Ao perder a conexão e navegar, o usuário
pode tentar novamente na mesma URL. Atualizações do worker aguardam o fechamento
das janelas da aplicação, sem recarregar artes em edição. Incremente `CACHE_NAME`
em `sw.js` ao modificar a tela offline ou seus recursos.

Execute `npm run test:pwa` (também incluído em `npm run verify`) para verificar
manifesto, ícones, rotas, autenticação, fallback offline e fluxo de instalação.

## Experiência mobile

Até 900 px, as telas usam cabeçalhos compactos, áreas de toque maiores e os
espaçamentos seguros do aparelho. A central e o catálogo têm navegação inferior
com **Início**, **Catálogo**, **Stories** e **Feed**. Os cartões, botões e links de
TV Indoor ficam ocultos no mobile; a rota direta continua disponível. No desktop,
os acessos a TV Indoor permanecem. O modo instalado é identificado tanto por
`display-mode: standalone` quanto pelo sinal do Safari no iOS.

O catálogo oferece filtros recolhíveis, categorias com rolagem horizontal,
paginação também no final da lista e edição em tela inteira. Cabeçalho e ações
do formulário permanecem visíveis enquanto os campos rolam. Na central, o código
de barras é lido pela câmera: **Ler com câmera** abre o leitor e inicia a captura
no mesmo toque. No mobile não há digitação manual nem leitura por dispositivo
externo. No desktop, continuam disponíveis a entrada manual, o leitor conectado
e a câmera opcional.

Stories e Feed mantêm o canvas ampliado e editável. Os botões quadrados **Fundo**,
**Produtos** e **Oferta**, à direita sob a grade, abrem os respectivos modais;
**Ajuste automático** e **Vincular** ficam à esquerda, e a exportação no cabeçalho.
Não há abas de etapas nem painel Ajustes no mobile: produtos, ofertas e textos
podem ser arrastados e redimensionados diretamente na arte.

`public/app-shell.css` e `public/js/app-shell.js` centralizam navegação, modo
instalado e ajuste ao teclado. Os estilos mobile específicos ficam em
`home.css`, `catalogue-mobile.css`, `stories-mobile.css` e `indoor-h.css`.
As alturas acompanham o VisualViewport, inclusive quando o teclado redimensiona
a tela, sem desativar o zoom do navegador.

`npm run test:app-mobile`, `npm run test:catalogue`, `npm run test:stories-mobile`
e `npm run test:indoor` verificam esses fluxos e integram `npm run verify`.
Ao validar no aparelho, confira instalação em standalone, rotação, teclado,
edição de produto, leitura pela câmera e os modais e gestos dos editores.

## Leitor pela câmera

No mobile, toque em **Ler com câmera** na central: o diálogo abre e já inicia
a câmera. Autorize o acesso, escolha Stories ou Feed e enquadre o código inteiro,
com boa iluminação. O leitor prefere a câmera traseira, confirma duas leituras
do mesmo código e abre o produto no formato escolhido. Não há campo de código,
envio manual nem opção de alternar para um leitor USB/Bluetooth no mobile.

No desktop, **Código de barras** mantém a entrada manual e o leitor conectado.
Para ler pela câmera, toque em **Usar câmera**; **Desligar câmera e digitar código**
retorna à entrada manual.

A câmera exige HTTPS em produção (ou `localhost` para desenvolvimento) e
permissão do navegador. O acesso ocorre apenas depois do toque do usuário, sem
microfone. Fechar o leitor, trocar para digitação no desktop, encontrar um código ou colocar
o app em segundo plano encerra a captura. Voltar ao app não religa a câmera
automaticamente. No mobile, uma pausa ou erro mantém a entrada manual oculta e
oferece **Tentar câmera novamente**. A captura só recomeça após esse toque;
erros na consulta do produto também não abrem o teclado nem reiniciam a câmera.
As imagens são processadas no dispositivo; somente o código identificado é
enviado à API existente de produtos.

O decodificador ZXing 0.23.0 é servido localmente e carregado sob demanda, sem
depender de `BarcodeDetector`, permitindo o uso em Safari/iOS. São aceitos
EAN-13, EAN-8, UPC-A e códigos numéricos GTIN em ITF/Code 128, sempre com tamanho
e dígito verificador válidos. Não é um leitor de QR codes.

Os módulos estão em `public/js/features/barcode/`; a biblioteca e licença estão
em `public/js/vendor/`. Não há dependência npm ou build adicional em produção.
Publique também os arquivos novos e mantenha `Permissions-Policy: camera=(self)`
no proxy, conforme o [guia de publicação](docs/deployment-plesk.md).
`npm run test:app-mobile` inclui decodificação de pixels reais de códigos gerados,
permissões negadas, cancelamento de pedidos pendentes e desligamento das câmeras.

## Imagens de produtos em WebP

As referências PNG já gravadas no SQLite e no manifesto continuam válidas.
Para `imagens/produto.png`, o servidor procura, nesta ordem, `produto.webp`,
`produto_resultado.webp` e o PNG original na mesma pasta. O sufixo `_resultado`
é aceito para arquivos gerados pelo conversor em lote. Preserve o nome completo,
incluindo o hash que já faz parte do nome; arquivos WebP vazios ou diretórios
não são tratados como conversões prontas.

A API entrega a URL WebP em `imagem_local_url` para catálogo, leitura por EAN
e editores. URLs PNG antigas redirecionam temporariamente para o WebP disponível,
com suporte a GET/HEAD e `Content-Type: image/webp` no arquivo final. Produtos
ainda não convertidos continuam usando PNG. Novos arquivos são detectados nas
próximas requisições, sem reiniciar o processo a cada lote.

Esta resolução ocorre na leitura: não reescreve o banco, o manifesto nem as
URLs externas de origem. Também permite salvar um cadastro cujo caminho antigo
PNG agora corresponde a um WebP. Não é necessário apagar o SQLite ou reimportar
o catálogo. As regras de autenticação e acesso à pasta de imagens permanecem.
Ícones do PWA, logotipos e fundos não participam desta conversão automática.

Publique o código atualizado, reinicie o Node uma vez e envie os WebP completos
para `imagens-produtos/imagens/` (ou `IMAGES_ROOT/imagens/`). Recarregue a tela
para obter as novas URLs; mantenha os PNG até validar os arquivos convertidos.
`npm run test:catalogue` inclui os testes de compatibilidade em
`scripts/product-images.test.mjs`.

## Rotas

### Cadastro de produtos

O formulário começa por **EAN → Enviar imagem → Nome → Subtítulo**, seguido de
fabricante, grupo, categoria, status, direção da imagem, princípio ativo e MS.
Os demais dados ficam em **Informações adicionais**. O upload mantém os zeros
iniciais do EAN no nome do arquivo quando o código contém de 8 a 14 dígitos.

**Cadastrar / editar fabricantes** abre um cadastro separado e persistente.
A lista inicial reúne os nomes do catálogo; espaços, maiúsculas e acentos não
geram fabricantes duplicados. A grafia mais usada é adotada inicialmente.
Editar um fabricante atualiza seus produtos vinculados. O cadastro do produto
aceita somente fabricantes registrados (ou o campo vazio).

Os grupos são **NÃO MEDICAMENTO, MIP, TARJADO e GENÉRICO**. O grupo Genérico
controla também o indicador legado `generico`. “Não Medicado” é apresentado como
“NÃO MEDICAMENTO”. As categorias “Medicamento” e “Medicamentos” aparecem juntas
como **Medicamento**, incluindo contagens e filtros, sem excluir produtos.

As caixinhas de Tarjado e Genérico já estão incluídas em `assets/imagens/`.
Todos os produtos desses grupos usam a caixinha correspondente no catálogo,
na campanha e nos editores, inclusive produtos antigos com foto própria. O indicador
legado `generico` seleciona a caixa de Genérico; nomes no plural também são aceitos.
Trocar de grupo troca a caixinha, sem sobrescrever a referência da foto individual.
Em **Configurar imagens padrão**, é possível substituir a caixinha de um grupo.
Essas substituições ficam no SQLite e em `IMAGES_ROOT/imagens/`, que precisam de
armazenamento persistente. Não é necessário configurar imagens nem reimportar a base
para usar as caixinhas incluídas no projeto.

As rotas `/api/manufacturers` e `/api/product-groups` são exclusivas do administrador.
Os testes deste fluxo fazem parte de `npm run test:catalogue`.

| Endereço | Uso |
| --- | --- |
| `/login` | Entrada com e-mail e senha |
| `/` | Central do administrador; redireciona clientes ao catálogo |
| `/catalogo` | Gestão para administradores; consulta para clientes |
| `/artes/stories` | Editor de artes para Stories |
| `/artes/feed` | Editor de artes para Feed vertical (4:5) |
| `/artes/indoor-h` | Carrossel de cinco produtos para TV Indoor horizontal (16:9) |
| `/campanha` | Importação e gestão para administradores; criação pelo catálogo para clientes |
| `/campanha/ofertas` | Campanhas globais vigentes e campanha pessoal do cliente |
| `/backgrounds` | Gestão de backgrounds, exclusiva do administrador |
| `/api/auth/session` | Sessão atual e token CSRF |
| `/api/auth/login` e `/api/auth/logout` | Entrada e saída via POST |
| `/api/*` | API JSON interna, protegida conforme o perfil |

Os caminhos antigos de arquivos continuam funcionando como compatibilidade, mas
novas telas devem ser registradas por rota semântica.

Na tela **Campanha**, os **Backgrounds da campanha** permitem vincular um fundo já
cadastrado para cada formato (Story, Feed e TV Indoor), com prévia da imagem.
Para alterar uma campanha existente, abra **Produtos e fundos**, escolha os fundos
e clique em **Salvar backgrounds**. Os anúncios abertos pelos produtos da campanha
vigente recebem o produto, o preço e o fundo daquele formato, incluindo
o wallpaper associado quando houver. **Sem vínculo** mantém a escolha habitual
no editor. Se um fundo vinculado for removido, o editor pede outra seleção e
preserva o produto e o preço. A atualização do banco é automática e mantém as
campanhas existentes; reimportar uma planilha não altera seus vínculos salvos.

A chamada da campanha na Central abre **`/campanha/ofertas`**. Administradores
criam campanhas globais por planilha. Clientes escolhem produtos do catálogo,
podem bipar o código de barras pela câmera e informam o preço final, com preço
antigo opcional. O preço antigo alimenta os campos **De / Por** dos editores.
Cada cliente pode manter uma campanha pessoal de até 50 produtos; ela aparece
somente na conta que a criou. Remover a campanha libera a criação de outra.
Campanhas globais do administrador continuam disponíveis para todos os clientes.

A lista de produtos
fica nessa tela, com busca, seleção individual, **Selecionar resultados** e
**Limpar seleção**. Selecionar resultados inclui todos os produtos disponíveis
da busca, inclusive os que ainda não aparecem na primeira página. A seleção
permanece ao buscar, carregar mais produtos e voltar dos editores na mesma aba.

**Exportar Feed em lote** e **Exportar Stories em lote** abrem o editor com o
primeiro produto e o fundo vinculado à campanha. Confira ou troque o fundo e clique
em **Baixar lote em ZIP**. Cada produto gera um PNG individual, com o preço atual
da campanha e ajuste automático, em 1080 × 1350 (Feed) ou 1080 × 1920 (Stories).
O painel mostra o progresso, permite cancelar e oferece o download novamente.
Lotes acima de 256 MB devem ser divididos em seleções menores. Falhas interrompem
o lote sem apresentar um ZIP incompleto como concluído.

**Criar vídeo Indoor** leva todos os selecionados ao editor, com seus preços e
o fundo da campanha. Nesse fluxo, o vídeo aceita a quantidade selecionada, inclusive
um produto ou mais de cinco. É possível revisar a ordem, remover produtos e
definir 10, 15 ou 20 segundos por oferta antes de conferir a prévia e baixar MP4.
O fluxo comum do Indoor continua usando cinco produtos.

Somente os IDs são guardados no navegador: preços, disponibilidade e vigência
são conferidos no servidor ao abrir a seleção e antes de gerar o lote de PNGs.
Uma seleção de uma campanha que deixou de ser vigente pede nova escolha.

## Editor de Feed

Abra **Feed** na central, na navegação ou no catálogo. O atalho **Feed** de cada
produto abre `/artes/feed?productId=ID` com o item selecionado. O leitor de código
de barras da central também permite escolher Stories ou Feed antes da leitura.

Feed usa 1080 × 1350 pixels, acompanhando a proporção 4:5 dos fundos enviados em
`camas-feed/`. A lista é carregada por `/api/feed-backgrounds`; as imagens são
servidas em `/feed-backgrounds/`. Para outra localização, configure
`FEED_BACKGROUNDS_ROOT`. Stories continua usando `camas-stories/` e 1080 × 1920.

Os formatos compartilham o editor, incluindo um produto, dois produtos, combo,
preços, texto livre, seleção, movimentação, redimensionamento, vínculo de
elementos, zoom, grade, ajuste automático, interface mobile, tour e exportações.
O PNG e o MP4 de 15 segundos usam o tamanho do formato selecionado e recebem
prefixos `feed-` ou `story-` no nome do arquivo. As condições de suporte a MP4
descritas abaixo também se aplicam ao Feed.

A configuração em `public/js/features/stories/formats.js` separa dimensões,
áreas iniciais de produtos, margem superior e origem dos fundos. O ajuste
automático respeita a área mais curta do Feed. `npm run verify` verifica os dois
formatos, incluindo geometria, dimensões do MP4, controles das páginas e fundos.

## Vídeo para TV Indoor

Abra **TV Indoor** na central ou acesse `/artes/indoor-h`. O editor cria um
carrossel horizontal de **1920 × 1080 pixels**, com **cinco produtos** em um
vídeo MP4 sem áudio. Os primeiros três segundos apresentam o wallpaper com zoom
suave e uma abertura diagonal que revela a primeira oferta. Cada produto tem seu
próprio tempo de exposição, escolhido entre **10, 15 ou 20 segundos** (10 por
padrão), com transições horizontais suaves. O final retorna ao wallpaper para
repetir o vídeo na televisão; fundos antigos sem wallpaper mantêm o carrossel,
com retorno ao primeiro produto.

A tela **Criar anuncio para Media Indoor** reúne fundo, produtos, ofertas e
prévia em um único editor, sem etapas. Os painéis **Fundo do anúncio** e
**Produtos** são retráteis e mantêm as escolhas ao serem recolhidos. Você pode
escolher o fundo ou os produtos primeiro. No celular, a prévia aparece acima
dos painéis, com os mesmos controles disponíveis.

Busque cinco produtos diferentes com imagem local. Em **Ofertas do anúncio**,
reordene os itens, escolha o tempo de cada um e preencha os preços opcionais.
A prévia atualiza automaticamente a cada alteração, mesmo durante uma seleção
parcial. Os atalhos abaixo do vídeo permitem conferir a abertura e cada oferta.
A exportação fica disponível quando os cinco produtos, o fundo e as imagens
estiverem prontos; seleções vindas da campanha mantêm sua quantidade de ofertas.

Use **Baixar MP4** no topo e acompanhe a geração abaixo da prévia. O vídeo é
criado no navegador; mantenha a página aberta até a conclusão. Depois, transfira
o arquivo para a televisão ou para o sistema de exibição da loja.

Os fundos ficam em `catalogo-crud/camas-indoor-h/` (a pasta `camas-indoor-h`
dentro da aplicação). Use `/backgrounds` para cadastrar o background e o
wallpaper juntos, em **PNG, JPG, JPEG ou WebP**, preferencialmente em 1920 × 1080.
O background recebe as ofertas e o wallpaper abre o vídeo. Se a pasta estiver
vazia, o editor informa que é necessário adicionar os fundos antes de exportar.
A lista é carregada por `/api/indoor-backgrounds`, e os arquivos são servidos
em `/indoor-backgrounds/`. Use `INDOOR_BACKGROUNDS_ROOT` para configurar outra
pasta, inclusive um diretório persistente na hospedagem.

O fundo preenche a tela sem deformação; proporções diferentes podem sofrer
recorte central. O layout segue a referência de Aniversário de Loja: produto
grande à esquerda, cartão de descrição à direita e preço promocional destacado
abaixo, com preço normal riscado quando informado. Produtos mantêm suas proporções
e textos longos se ajustam ao espaço disponível. A área animada fica entre
x=324–1604 e y=270–1032, preservando o título superior e os balões laterais.
Outros backgrounds devem reservar essa mesma área para as ofertas. A exportação
gera MP4/H.264 a 30 quadros por segundo usando WebCodecs no próprio navegador.
É necessário **HTTPS ou localhost** e codificação H.264 disponível, como em
Chrome ou Edge compatíveis. O editor verifica o suporte antes de exportar.

O fluxo tem módulos próprios em `public/js/features/indoor/`. O codificador
MP4 é compartilhado com Stories e Feed; os editores desses formatos continuam
usando suas próprias composições e dimensões. Execute `npm run test:indoor`
para verificar seleção, ordem dos produtos, animação e exportação Full HD.

## Editor de Stories no celular

Em telas de até 900 pixels, Stories e Feed mantêm o canvas ampliado, sem abas
de etapas e sem painel **Ajustes**. À direita, sob a grade, três botões quadrados
abrem **Fundo**, **Produtos** e **Oferta**. À esquerda ficam **Ajuste automático**
e **Vincular**; a exportação permanece no cabeçalho.

O modal de fundo fecha assim que uma opção é escolhida. O modal de produtos
fecha quando a seleção exigida está completa: um produto no modo individual ou
dois nos modos com dois produtos. O modal de oferta reúne preços e
texto livre; **Salvar oferta** confirma a edição e retorna à arte.

Toque em um produto, cartão de oferta ou texto para selecioná-lo. Arraste para
reposicionar e use as alças para redimensionar diretamente no canvas.
**Ajuste automático** continua disponível para organizar um ou dois produtos
e combos, e **Vincular** controla o movimento conjunto dos elementos.

Os campos usam teclado apropriado e fontes de pelo menos 16 pixels. Os modais
acompanham a altura visível quando o teclado abre. O layout considera a área
segura do aparelho e a orientação horizontal; os botões principais têm áreas
de toque de pelo menos 44 pixels.

Desktop e mobile compartilham os mesmos controles e canvas. Mudar o tamanho
da janela preserva produtos, preços, posições e downloads em andamento; o
desktop mantém seus painéis. O tour mobile apresenta a barra de ferramentas
e os controles correspondentes ao fluxo de edição por modais.

O comportamento fica em `public/js/features/stories/mobile-editor.js`, os estilos
em `public/stories-mobile.css` e os testes em `scripts/stories-mobile.test.mjs`
e `scripts/stories-gestures.test.mjs`.
Execute `npm run test:stories-mobile` ou `npm run verify`. Os testes verificam
navegação, foco, teclado virtual e restauração dos controles com DOM simulado;
a aparência e os gestos devem também ser conferidos em aparelhos reais.

## Preços de Stories

Os campos de preço usam entrada automática em centavos: `1` vira `0,01`,
`1234` vira `12,34` e `123456` vira `1.234,56`. Não é necessário digitar
vírgula. A máscara vale para ambos os preços e para o preço único do combo,
aceita valores colados com formatação e atualiza a prévia durante a digitação.
Apagar o conteúdo deixa o campo vazio novamente.

## Ajuste automático de Stories

No editor, o botão **Ajuste automático**, abaixo de **Oferta**, dimensiona e
posiciona as imagens e os cartões de descrição/preço conforme a composição.
Um produto recebe uma oferta central; dois produtos mantêm ofertas independentes;
o combo agrupa as imagens com um único cartão e preço. O ajuste compara disposições
laterais e empilhadas, respeita a proporção das imagens, as margens da arte e o
espaço do texto livre existente.

O botão fica disponível quando todas as imagens necessárias estão carregadas,
mesmo antes de preencher os preços. Depois do ajuste, os controles de tamanho
partem de 100% e os elementos continuam editáveis. Se não houver espaço, a
composição atual é preservada. A prévia e o PNG usam as mesmas posições.

A geometria fica em `public/js/features/stories/auto-layout.js`, com testes em
`scripts/stories-auto-layout.test.mjs` executados por `npm run test:stories-layout`
e incluídos em `npm run verify`.

## Exportação de Stories em MP4

Com o fundo, os produtos e os preços preenchidos, clique em **Baixar MP4 · 15 s**.
O vídeo tem 1080 × 1920 pixels, animações a 30 quadros por segundo e duração de 15 segundos,
sem áudio. Produtos, cartões de descrição/preço e texto livre entram suavemente
em sequência; a oferta permanece parada para leitura de 1,5 a 13,5 segundos e
sai com animação no final. O fundo permanece fixo.

A exportação funciona com um produto, dois produtos e combos, usando as posições
e os tamanhos definidos no editor. A arte é capturada no clique: alterações feitas
enquanto o vídeo é gerado não entram no arquivo em andamento. O painel exibe o
progresso, permite cancelar e oferece um link para baixar novamente o resultado.
**Baixar PNG** continua disponível como exportação de imagem.

O MP4 é codificado em H.264 no navegador, usando WebCodecs e um muxer servido
localmente. É necessário acessar por HTTPS ou localhost e usar um navegador com
codificação H.264 disponível (por exemplo, Chrome ou Edge atualizados). Se o
ambiente não oferecer suporte, o editor apresenta a orientação no painel de
exportação. Nenhum FFmpeg ou serviço externo é necessário no servidor.

Os módulos `video-animation.js` e `video-export.js` ficam em
`public/js/features/stories/`. A biblioteca e sua licença estão em `public/js/vendor/`.
Os testes de animação e exportação são executados por `npm run test:stories-video`
e fazem parte de `npm run verify`.

Stories, Feed e Indoor TV mapeiam os intervalos de movimento antes da exportação.
Somente esses intervalos são desenhados e codificados a 30 fps; cada intervalo
estático é gravado uma única vez, com duração estendida no MP4 (taxa variável),
preservando o tempo total e os instantes das transições. O mapa de Stories/Feed
usa os mesmos atrasos e durações das camadas de produto, descrição e texto; a
abertura opcional acrescenta três segundos e inclui seu fade. O mapa da TV cobre
o zoom e a revelação da abertura, as transições entre produtos e o retorno ao
início, respeitando a duração escolhida para cada produto.

Como referência, uma composição com dois produtos, descrições e texto usa 77
quadros em vez de 450 (15 s), ou 93 em vez de 540 com abertura (18 s).
Uma TV com cinco produtos de 10 s usa 60 em vez de 1.500 quadros, ou 163 em vez
de 1.590 com abertura. A redução de tempo de exportação depende do dispositivo.
Chamadas ao exportador sem um mapa continuam renderizando todos os quadros;
um mapa vazio declara um vídeo inteiramente estático.

Os testes verificam que cada quadro omitido seria idêntico, além das durações
individuais gravadas na tabela `stts` do MP4. A correção local do muxer para a
duração do último quadro está documentada em `public/js/vendor/README.md`.

## Tour guiado

A central, o catálogo e o editor de Stories apresentam um tour contextual na
primeira visita a cada seção. O guia destaca os controles, acompanha a rolagem e
permite avançar, voltar ou sair sem modificar os produtos ou a arte. O botão
**Tour guiado**, disponível nas três telas, permite começar novamente.

A preferência e o progresso são salvos na chave `vidamix:tour` do `localStorage`
do navegador, sem cookies nem envio ao servidor. Assim, recarregar a página pode
retomar o passo atual; uma seção concluída não repete o tour automaticamente.
Pular o tour, fechá-lo ou usar Escape antes da conclusão dispensa os tours
automáticos de todas as seções; o botão **Tour guiado** continua disponível.
Esse estado pertence ao navegador e à origem da aplicação: limpar os
dados do site, usar outro navegador ou acessar por outra origem reinicia a
experiência. Se o armazenamento estiver indisponível, o guia continua utilizável,
mas a preferência não será preservada ao recarregar a página.

Os textos e alvos ficam em `public/js/features/tour/steps.js`, identificados pelos
atributos `data-tour` das páginas. `TOUR_VERSION` controla a versão da experiência;
incremente-o quando uma mudança relevante justificar apresentar o tour novamente.

## Executar

Na pasta `catalogo-crud`, instale as dependências com `npm.cmd ci`. Se ainda
não houver `.env`, copie `.env.example` para `.env` e preencha os dados MySQL.
Preserve o `.env` existente quando ele já estiver configurado.

| Variável | Uso e padrão |
| --- | --- |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Conexão à base que contém `cliente`; obrigatórias |
| `DB_PORT` | Porta MySQL; padrão `3306` |
| `DB_SSL` | `true` habilita TLS com validação do certificado; padrão `false` |
| `APP_ORIGIN` | Origem pública opcional, como `https://studio.exemplo.com`, sem caminho, query ou fragmento |
| `AUTH_COOKIE_SECURE` | Padrão `true` quando `NODE_ENV=production`; `false` nos demais ambientes |
| `AUTH_TRUST_PROXY` | Padrão `false`; habilitar somente atrás de proxy confiável que controle os cabeçalhos encaminhados |

O servidor carrega automaticamente `catalogo-crud/.env` com `process.loadEnvFile`;
variáveis já definidas pelo ambiente do processo ou pelo painel da hospedagem
têm prioridade. O servidor valida a conexão e as colunas de `cliente` antes de
iniciar. A conexão MySQL atualmente configurada não oferece TLS; mantenha
`DB_SSL=false` enquanto isso não mudar no servidor do banco.

```powershell
npm.cmd run start
```

Abra `http://localhost:3333/login`. Para desenvolvimento com reinício automático:

```powershell
npm.cmd run dev
```

Consulte `src/config.mjs` para a porta e os diretórios de origem. Defina as
variáveis no `.env`, no ambiente do processo ou no painel da hospedagem.
O SQLite continua responsável pelo catálogo e pelas sessões, e precisa ser
gravável; o MySQL é a fonte dos usuários.

## Verificar

```powershell
npm.cmd run verify
```

Esse comando valida a sintaxe dos módulos, testa a persistência do tour,
o ajuste automático, a máscara dos preços, o fluxo mobile, a seleção e o carrossel
Indoor, as animações e a exportação MP4,
e executa um teste de fumaça das rotas de páginas, API e arquivos estáticos.
Os testes do MP4 usam o muxer real e simulam o codificador do navegador para
verificar duração, resolução, cancelamento e liberação de recursos. A reprodução
e a aparência do vídeo também devem ser conferidas em um navegador compatível.

## Publicação

O projeto está preparado para ser executado no Plesk com Node.js 22.13+.
Antes de publicar, mantenha o SQLite, o catálogo de importação e as imagens em
um caminho persistente, configure as variáveis de acesso MySQL e execute
`npm.cmd run check:production` com `NODE_ENV=production` no ambiente.
Configure o **Document Root** como `catalogo-crud/web-root`, que contém apenas
`.gitkeep`. Todas as requisições, inclusive arquivos `.html`, precisam passar
pelo Node; apontar o Document Root para `public` permite contornar o login.

O procedimento completo, com caminhos, variáveis e rollback, está em
[docs/deployment-plesk.md](docs/deployment-plesk.md).

## Estrutura

```text
src/
  config.mjs             configuração centralizada
  database/              persistência e inicialização do SQLite
  http/                  router, respostas, erros e arquivos estáticos
  modules/               regras por domínio (produtos, stories, ...)
  routes/                rotas de página e API

public/
  login.html             entrada com e-mail e senha
  index.html             central de criação
  catalogo.html          catálogo
  stories.html           editor de Stories
  indoor-h.html          seleção e vídeo para TV Indoor
  js/features/stories/   estado, DOM e comportamento do editor
  js/features/indoor/    seleção, prévia e carrossel horizontal
  js/features/tour/      tour contextual e progresso no navegador

docs/                    decisões e convenções de arquitetura
scripts/                 verificações locais
web-root/                Document Root vazio para o Plesk
.env.example             exemplo de configuração sem credenciais reais
```

Leia [a arquitetura detalhada](docs/architecture.md) antes de criar um novo
formato ou integração.

## Cache de imagens e carregamento

Backgrounds de Stories, Feed e Indoor e imagens de produtos recebem URLs com
`?v=` calculado pelo tamanho e pelas datas de alteração do arquivo. Imagens
inalteradas são reaproveitadas pelo cache local do navegador por até um ano.
Adicionar um fundo não invalida os demais; substituir um arquivo gera uma nova
URL automaticamente, sem precisar reiniciar a aplicação. Os diretórios de fundos
continuam sendo a fonte dos arquivos, sem alterar imagens originais ou o banco.

A lista de fundos é revalidada a cada abertura do editor (ou ao atualizar os
fundos no Indoor), usando ETag/304 quando nada mudou. Miniaturas são carregadas
sob demanda e decodificadas de forma assíncrona; selecionar outro fundo preserva
as miniaturas existentes. O servidor gera miniaturas WebP de até 240 × 240 pixels
e versões da arte limitadas a 1080 × 1920 (Stories), 1080 × 1350 (Feed) ou
1920 × 1080 (Indoor), preservando a proporção e os arquivos originais.
Esses arquivos ficam em `CATALOG_STORAGE_ROOT/background-cache`, são gerados
sob demanda uma única vez por versão e reaproveitados nas visitas seguintes.
A conversão usa Sharp, com uma imagem por vez e limite de fila. Arquivos inválidos
retornam erro sem enviar o original pesado como alternativa. O diretório de cache
precisa ser gravável pelo processo Node.js.

O editor mantém no máximo quatro entradas no cache de imagens decodificadas.
Ao trocar fundos rapidamente, termina a carga atual e processa somente a seleção
mais recente, evitando decodificações simultâneas de fundos intermediários.
As miniaturas e a imagem da arte têm caches independentes por URL.

Ao publicar esta versão, execute `npm ci` (ou **NPM Install** no Plesk) no servidor
e reinicie a aplicação. Isso instala o Sharp com o binário adequado ao sistema
operacional; não copie a pasta `node_modules` do Windows para o servidor Linux.

Em HTTPS ou localhost, o service worker também mantém as imagens já utilizadas
em Cache Storage entre visitas e atualizações do aplicativo. Esse cache é limitado
a 240 imagens/96 MiB, com até 12 MiB por arquivo; versões substituídas são
descartadas. O navegador pode remover dados locais por falta de espaço ou quando
o usuário limpa o armazenamento. Nesses casos, ou se o cache estiver indisponível,
as imagens são baixadas novamente normalmente. Arquivos maiores usam o cache HTTP.
As páginas e os dados de produtos continuam sendo consultados no servidor.

A navegação entre páginas mostra uma barra de progresso e o aviso “Carregando
tela…”, respeitando redução de movimento e restaurando o estado ao voltar pelo
histórico. Após publicar esta atualização, feche as abas antigas do aplicativo
e reabra para ativar o novo service worker sem interromper edições em andamento.

## Crescer sem acoplamento

Para um formato novo, crie o módulo em `public/js/features/<formato>/`,
registre `/artes/<formato>` e mantenha regras ou dados próprios em
`src/modules/<formato>/`. Uma arte de frente e verso deve ser modelada como um
documento com páginas ordenadas, cada uma com seu canvas e elementos.

Segredos de integração, tokens de redes sociais e tarefas de publicação devem
permanecer exclusivamente no servidor. O banco local em `data/` não é
versionado.
