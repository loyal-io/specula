# Changelog

## 0.1.0 (2026-12-11)


### Novidades

* adiciona a árvore e a leitura segura de arquivos no server ([5d28fd0](https://github.com/loyal-io/specula/commit/5d28fd0328fb350cc8d4ec99d42eb175700fe362))
* adiciona árvore de arquivos da tela do leitor ([7f92de1](https://github.com/loyal-io/specula/commit/7f92de1baa2b1616ebe0351541e081b79e4c5fad))
* adiciona as rotas de arquivos com a trava de host no server ([1a8c884](https://github.com/loyal-io/specula/commit/1a8c884259fb401000553a1bec1d9c63f36cda42))
* adiciona barra, aviso e rodapé da tela do leitor ([44a6f86](https://github.com/loyal-io/specula/commit/44a6f868681f8bbef04c1ef33f8634f4db5530c4))
* adiciona CodeView da tela do leitor ([150bb1e](https://github.com/loyal-io/specula/commit/150bb1e173d86355cf32e0af8824eedbbd7abc2d))
* adiciona composables da tela do leitor ([5c0cf74](https://github.com/loyal-io/specula/commit/5c0cf7463c02a5cf60280a8ec7dacbd0372473cd))
* adiciona folder na árvore e markdownMode no estado ([a72bf4c](https://github.com/loyal-io/specula/commit/a72bf4ca2372304363bd804b7ae71d3a0283a081))
* adiciona o comando specula com porta livre automática ([41e5cf3](https://github.com/loyal-io/specula/commit/41e5cf35982808adf57647a991437ede165bc61a))
* adiciona o contrato do shared com erros, árvore, diff e eventos ([ba3e4cb](https://github.com/loyal-io/specula/commit/ba3e4cb2b70ee00473067373fc8d2a2c2c08cf0a))
* adiciona regras de domínio da tela do leitor ([3adc6a6](https://github.com/loyal-io/specula/commit/3adc6a6476d6da9efa97a82f75fa55ebb1e912da))
* assina o fluxo ao vivo na tela e planeja o que buscar ([da84600](https://github.com/loyal-io/specula/commit/da846003e143b36d3c20a32454cd2899ef8dab35))
* avisa a tela por SSE e reabre a subpasta que falhou ([3e455d2](https://github.com/loyal-io/specula/commit/3e455d2e886f1724596415eda1dac81fe9b3c446))
* **client:** chamadas ao server por HTTP com o hono/client ([0b4715e](https://github.com/loyal-io/specula/commit/0b4715ea241b4badb0c1498d841a9e114948f5e4))
* **client:** contrato da API e versão em memória ([25f7d31](https://github.com/loyal-io/specula/commit/25f7d313fca4dd951c0aaad5672cba42fcce901b))
* **client:** estado da tela com um dono só ([9562109](https://github.com/loyal-io/specula/commit/95621094b75b83521691c5510ba0b5a783fba174))
* **client:** liga o Tailwind e a fonte do código ([75957a8](https://github.com/loyal-io/specula/commit/75957a8b97575b2fb3381d7ecd437085164c3473))
* **client:** regras puras de tema, fonte e arquivo inicial ([c1fb371](https://github.com/loyal-io/specula/commit/c1fb3710c6ef860685dc11491fd066be2e7abddd))
* **client:** tamanho da fonte do código pelo teclado ([0ed919d](https://github.com/loyal-io/specula/commit/0ed919da4f9a82378c29e42f585e6980d03bd8ab))
* **client:** tema light/dark com contraste conferido ([77bc9d4](https://github.com/loyal-io/specula/commit/77bc9d40d3f7c06d7f054ecb837e71b33b13e643))
* **client:** tema que segue o Windows ou a escolha salva ([87ff601](https://github.com/loyal-io/specula/commit/87ff601b40c7901a8236933b8ee92303d5e8fcb8))
* converte o Markdown em pedaços, também em segundo plano ([d2d2a49](https://github.com/loyal-io/specula/commit/d2d2a49c7c7fe9dd04defd82f069c607de2b6b2e))
* filtra e agrupa mudanças da pasta ([c32155a](https://github.com/loyal-io/specula/commit/c32155a4b5e3979d5ff13e3652630cbdaeee41c7))
* ligar o ao vivo à tela com coloração em pedaços ([2b2e509](https://github.com/loyal-io/specula/commit/2b2e509477425bead7259c884cfcd54490ca196b))
* monta a tela do leitor ([ee081be](https://github.com/loyal-io/specula/commit/ee081beedd6913f2f843b2e0f66c304624343f0d))
* mostra a situação do ao vivo no rodapé e o aviso de apagado ([7035368](https://github.com/loyal-io/specula/commit/7035368586c36ec6ab8b3951ad59a5f57083eab0))
* mostra só as linhas visíveis e copia o arquivo todo com Ctrl+A ([3197901](https://github.com/loyal-io/specula/commit/3197901a4adf0e48d7d32a2270a33c3ccfd8dc76))
* observa a pasta e agrupa mudanças no server ([82876c3](https://github.com/loyal-io/specula/commit/82876c388ec5d8e67ea866c4e34c647cacb5b2b7))
* recolore só as linhas que mudaram ao atualizar o arquivo ([873d5f9](https://github.com/loyal-io/specula/commit/873d5f965859c72472990b0aed3bf1ad638be2fd))
* renderizar markdown e servir imagens locais no passo 5b ([dd8f0e1](https://github.com/loyal-io/specula/commit/dd8f0e1371ed42b55b9b5c2ed619c5040502a10a))
* **shared:** adiciona contrato de eventos ao vivo ([c87bc5e](https://github.com/loyal-io/specula/commit/c87bc5e0ed9f37b4161e92df7db95d0e76e81f06))
* versão, comando, tela embutida e memória no server ([b5c5bb6](https://github.com/loyal-io/specula/commit/b5c5bb6084cfa9c68cdfd97dbdbf7bb694095c18))


### Correções

* diminuir o lote de coloração para 4 linhas ([5180cad](https://github.com/loyal-io/specula/commit/5180cadc101e13c7b304e77bfa114018ac720507))
* mantém o modo markdown quando o estado não o envia ([57e5c5c](https://github.com/loyal-io/specula/commit/57e5c5c662838d1f942f630bf8d514030b1fcf0e))
* mantém o nome da pasta visível ao rolar a árvore ([747941d](https://github.com/loyal-io/specula/commit/747941d43923f09d83df0864bb9a1e77850d5398))
* protege a renderização do markdown e o botão copiar ([86cf860](https://github.com/loyal-io/specula/commit/86cf860f03b75e18df0e81ceb9806e060bd21c93))
* recomeça o Markdown ao vivo sem fila e tira a cor de bloco enorme ([920b381](https://github.com/loyal-io/specula/commit/920b381c175a2c1dce1991e263288887990dbd04))
