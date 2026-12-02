# Formas vivas

Os 330 recortes das *Kunstformen der Natur* de Ernst Haeckel publicados por Scott Draves em [draves.org/pix/kdn](https://draves.org/pix/kdn/) transformados em sprites animados. Cada exemplar ganha um programa de movimento próprio, decidido a partir da biologia do grupo, da forma medida no desenho e de uma anotação feita à mão para cada um dos 330.

O visualizador tem três modos: **Ambientes** (quatro habitats onde os exemplares vivem como indivíduos: mar aberto, fundo do mar, lagoa e chão da mata), **Pranchas** (as figuras de cada grupo animadas sobre papel, como nas pranchas originais) e **Exemplar** (inspetor com as camadas de movimento, a malha, os campos geométricos e a exportação de folhas de sprites).

A interface abre em inglês e tem um seletor EN/PT no cabeçalho; a escolha fica guardada no navegador e também pode vir na URL (`?lang=pt`). Os textos da interface estão em `web/js/i18n.js`; as descrições dos grupos e as notas dos exemplares em português saem de `tools/annotations.json` e as em inglês ficam em `web/data/text.en.json`.

## Como rodar

```sh
npm install              # só para os scripts de controle e exportação (Playwright)
npm run serve            # http://localhost:8765
```

Os assets já processados estão em `web/assets` e `web/data`. Para reprocessar a partir dos originais:

```sh
sh tools/fetch.sh                        # baixa os 330 PNGs com alfa para source/ (~590 MB)
uv run python tools/build_assets.py      # texturas, campos e manifesto (~13 min)
```

Com o servidor de pé:

```sh
npm run qa       # mede dobras da malha em todos os exemplares (tools/reports/folds.json)
npm run bake     # gera sprites/<grupo>/<id>.webp + .json (48 quadros, 160 px)
FRAMES=96 CELL=256 FORMAT=png npm run bake
```

## Como a deformação funciona

A abordagem é a de uma malha deformada por campos geométricos, calculada uma vez por exemplar e animada na GPU.

**Análise da forma** (`tools/build_assets.py`). Do canal alfa saem os componentes conexos (desenhos com vários indivíduos, como as células flageladas ou as desmídias duplas, animam cada corpo com fase própria), o centro e o raio do corpo sólido, a simetria rotacional (espectro angular de Fourier do alfa e da luminância) e o alongamento. Sobre a forma se constrói um grafo de pixels e se calculam, por Dijkstra com múltiplas fontes:

- a distância geodésica até a raiz (o núcleo do corpo, o pedúnculo ou o eixo do corpo), que mede o quanto cada ponto está "para fora" num membro, seguindo o próprio membro e não a linha reta;
- o ângulo, em volta do centro, de onde cada membro se prende, que dá a fase das ondas metacrônicas (tentáculos que batem em sequência ao redor da umbrela);
- o esqueleto de vermes, lesmas e pedúnculos, extraído como caminho mínimo num grafo que penaliza a proximidade da borda (por isso segue o eixo medial), e o parâmetro ao longo dele, suavizado sobre a malha para não saltar nas curvas;
- a espessura local e a meia-largura do tubo, que separam o que é rígido do que é fino e flexível.

Esses campos são amostrados numa grade de 6 px que vira a malha. Triângulos que ligariam partes diferentes do corpo (dois tentáculos vizinhos, voltas de um braço enrolado, um verme que encosta em si mesmo) são cortados, para que cada parte se mova sozinha.

**Camadas de movimento** (`web/js/shaders.js`, `web/js/motion.js`). O shader de vértice soma deslocamentos analíticos:

- pulso da umbrela, com contração rápida e relaxamento lento, e os tentáculos atrasados ao longo da distância geodésica;
- flexão dos membros como uma onda de curvatura que viaja da raiz para a ponta; o ângulo acumulado gira cada ponto em torno da raiz do seu membro, de modo que um braço enrolado se move inteiro;
- deformação por esqueleto: a curva é dobrada preservando o comprimento e cada ponto acompanha o referencial local, então o corpo do verme ondula sem engordar nem afinar, e a cabeça de um esporângio acena rigidamente na ponta da haste;
- respiração e lobos (com a ordem de simetria medida), ondulação da borda, peristalse ao longo do tubo, recolhimento dos lofóforos em direção à raiz, pulsação individual de células e zooides detectados no desenho, espirais que giram em sentidos opostos dentro das conchas, tremor fino só nas estruturas finíssimas (cílios, axópodes, cerdas);
- por fim uma homografia por componente: inclinação 3D em precessão (o disco bambeia como uma moeda), balanço em torno do pivô e afastamento de pedaços de uma colônia que se divide. A luz e o brilho especular da sílica acompanham a inclinação.

Todas as frequências são números inteiros de ciclos por laço, então qualquer exemplar fecha um laço perfeito e pode virar folha de sprites sem emenda.

**Controle de qualidade.** `tools/qa_folds.mjs` renderiza cada exemplar ao longo do laço pintando de vermelho os triângulos invertidos (dobras da malha) e mede a fração da área. Na versão atual nenhum dos 330 passa de 0,2% em nenhum quadro. O inspetor mostra o mesmo teste ao vivo.

## Anotações por exemplar

`tools/annotations.json` guarda, para cada grupo, habitat, perfil de movimento e locomoção, e para cada exemplar as decisões que a análise automática não toma sozinha: onde fica a cabeça de cada lesma, que colônias pendem de um flutuador, onde estão as espirais do lofóforo de cada braquiópode, qual espinho de ouriço gira sobre a base, que líquen só incha com a umidade, qual radiolário tem um halo de axópodes que precisa tremer mais. Cada entrada traz uma nota com o raciocínio, que o inspetor exibe.

## Estrutura

```
source/                 PNGs originais (não versionados; tools/fetch.sh)
tools/build_assets.py   análise e campos geométricos
tools/annotations.json  anotações por grupo e por exemplar
web/data/text.en.json   grupos e notas em inglês
tools/debug_fields.py   painéis de depuração dos campos
tools/qa_folds.mjs      controle de dobras
tools/bake_sprites.mjs  exportação em lote das folhas de sprites
web/                    visualizador (WebGL2, sem etapa de build)
sprites/                folhas geradas (webp + json com quadros, colunas e duração do laço)
```

## Créditos e licença

Desenhos de Ernst Haeckel, *Kunstformen der Natur* (publicados de 1899 a 1904), em domínio público. Canais alfa de Scott Draves, sob licença [Creative Commons Atribuição-CompartilhaIgual](http://creativecommons.org/licenses/by-sa/1.0/); por isso as texturas, os sprites e as animações derivadas deste repositório seguem a mesma licença (CC BY-SA), com atribuição a Haeckel e a Draves.
