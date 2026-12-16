# Instruções técnicas para gerar temas com IA

## Arquivo mestre

- Gere uma única imagem vertical na proporção 3:4 ou 4:5.
- Resoluções recomendadas: 1080 × 1440 px (3:4) ou 1080 × 1350 px (4:5). Mínimo aceito: 600 px de largura e 800 px de altura, respeitando uma das proporções.
- Formatos aceitos: PNG, JPG/JPEG ou WEBP; até 20 MB.
- Use a imagem em tela cheia, sem moldura, margem externa ou composição de mockup.
- A plataforma cria as versões dos outros formatos a partir desta imagem mestre.

## Coordenadas e áreas

Considere a origem `x=0, y=0` no canto superior esquerdo. As áreas verticais são proporcionais e valem para as duas resoluções mestre.

| Área | Coordenadas | Uso técnico |
| --- | --- | --- |
| Cabeçalho | `y=0–23,7%` da altura (341 px em 1440; 320 px em 1350) | Arte e título do tema. |
| Corpo | `y=23,7–92,1%` da altura | Fundo central livre para conteúdo inserido pela plataforma. |
| Rodapé | `y=92,1–100%` da altura (114 px em 1440; 107 px em 1350) | Faixa inferior do tema. |
| Margem segura | 6% de cada borda (aprox. 65 px na largura de 1080) | Manter textos e elementos essenciais dentro desta margem. |

## Corredores do cabeçalho

Mantenha duas faixas verticais lisas, simétricas em relação ao centro da imagem, sem elementos gráficos, texto, contorno, sombra, textura ou variação de cor:

- Esquerda: `x=173–237` (`[173,238)`, 65 px; 16%–22% da largura).
- Direita: `x=842–906` (`[842,907)`, 65 px; 78%–84% da largura).
- As faixas atravessam todo o cabeçalho, de `y=0` a `y=340`.
- O título e a arte principal do cabeçalho ficam entre os corredores, em `x=238–841`.
- Elementos centrais podem avançar um pouco abaixo do cabeçalho. Nesse trecho, preserve os corredores sem detalhes para que a expansão lateral continue usando apenas cores lisas.

## Corpo e rodapé

- Mantenha a área central do corpo livre de títulos, logotipos e elementos que precisem ser preservados na arte final.
- Use uma cor de fundo uniforme ou com baixa variação no centro do corpo, para permitir a expansão vertical dos Stories.
- Textos e elementos essenciais devem respeitar a margem segura de 65 px. Elementos decorativos periféricos podem chegar às bordas.
- Evite colocar informações essenciais no rodapé.

## Formatos derivados

- Stories: 1080 × 1920 px (9:16).
- Feed: 1080 × 1350 px (4:5).
- TV horizontal: 1920 × 1080 px (16:9).
- Precificador: cabeçalho horizontal derivado da imagem mestre.

Não gere arquivos separados para cada formato. Envie somente a imagem mestre 3:4 ou 4:5.
