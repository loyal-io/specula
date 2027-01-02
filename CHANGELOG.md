# Changelog

## [0.2.0](https://github.com/loyal-io/specula/compare/v0.1.0...v0.2.0) (2027-01-02)


### ✨ Novidades

* **ui:** adiciona as cores dos botões ao tema ([6c68001](https://github.com/loyal-io/specula/commit/6c68001abe949efb9f937b4c2c7d4e06f8fa96bb))

## [0.1.0](https://github.com/loyal-io/specula/compare/v0.1.0-rc.2...v0.1.0) (2026-12-28)


### Manutenção

* lança a versão 0.1.0 ([f1daf81](https://github.com/loyal-io/specula/commit/f1daf817667fd2f125d2bc9da6fe194e45838179))

## [0.1.0-rc.2](https://github.com/loyal-io/specula/compare/v0.1.0-rc.1...v0.1.0-rc.2) (2026-12-28)


### ✨ Novidades

* ao vivo relê só a pasta pai do que mudou ([a082bfb](https://github.com/loyal-io/specula/commit/a082bfb66109a34644bb1eb2cbb74ba6194ddd8d))
* carrega a árvore um nível por vez e remove a rota tree ([1834cdd](https://github.com/loyal-io/specula/commit/1834cdd3f269727f60c2f4d1b417a7e9ab7e3b02))
* **client:** envia as pastas abertas ao server e relê ao abrir ([b709538](https://github.com/loyal-io/specula/commit/b709538bde6c88a8162ec381285c34d05acf9a49))
* **client:** mostra N de M na pasta cortada e esmaece pastas geradas ([865ac8d](https://github.com/loyal-io/specula/commit/865ac8d4d2b3f763f3c0ce18ac90d4f994085a0d))
* **client:** virtualiza a árvore de arquivos com o TreeVirtualizer ([aeaf888](https://github.com/loyal-io/specula/commit/aeaf88896d882b54c037a2712efee74e50b9626a))
* eleva a trava por pasta para 100.000 itens (provisória) ([29efae0](https://github.com/loyal-io/specula/commit/29efae0be0975a54977870e1124a50f51170129d))
* lista os filhos de uma pasta sob demanda (rota children) ([a5c0562](https://github.com/loyal-io/specula/commit/a5c056227aa3b937290753b8a1fe036e0e910800))
* permite ler arquivos dentro de pastas antes escondidas ([744461f](https://github.com/loyal-io/specula/commit/744461fa9151633efb49c8fab7f573bb805b9a5f))
* **server:** observa só as pastas abertas ([0444039](https://github.com/loyal-io/specula/commit/0444039c5a9201b0d2e3d9ec08fd198584dbff5d))

## 0.1.0-rc.1 (2026-12-24)


### Novidades

* abre a janela do app pelo comando specula ([b49780a](https://github.com/loyal-io/specula/commit/b49780a85273e07f1010c8f3b94f56e0e052900b))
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
* ajusta largura de leitura e janela mínima, corta atalhos da UX ([423a994](https://github.com/loyal-io/specula/commit/423a994e3b20729ba02df1a34dae39175903e47c))
* assina o fluxo ao vivo na tela e planeja o que buscar ([da84600](https://github.com/loyal-io/specula/commit/da846003e143b36d3c20a32454cd2899ef8dab35))
* avisa a tela por SSE e reabre a subpasta que falhou ([3e455d2](https://github.com/loyal-io/specula/commit/3e455d2e886f1724596415eda1dac81fe9b3c446))
* **client:** adiciona a barra de busca no arquivo ([6ef56b6](https://github.com/loyal-io/specula/commit/6ef56b678dfd6a945589b23ff3d31a7ea093141b))
* **client:** adiciona a lógica pura da busca no arquivo ([557ed53](https://github.com/loyal-io/specula/commit/557ed5383969841515b688d762a22bc9ccb92b15))
* **client:** adiciona as cores do realce da busca ([f839752](https://github.com/loyal-io/specula/commit/f83975250ffc580dd0852c618d8beef75358fc27))
* **client:** adiciona o estado da busca no arquivo ([8c5de48](https://github.com/loyal-io/specula/commit/8c5de485f0edbb7cb037514f9b53bdaae68d1aad))
* **client:** captura as teclas da busca pela tela ([0f9065c](https://github.com/loyal-io/specula/commit/0f9065c63c83a1f2e4324b66b64ca8cab0aac4d8))
* **client:** chamadas ao server por HTTP com o hono/client ([0b4715e](https://github.com/loyal-io/specula/commit/0b4715ea241b4badb0c1498d841a9e114948f5e4))
* **client:** contrato da API e versão em memória ([25f7d31](https://github.com/loyal-io/specula/commit/25f7d313fca4dd951c0aaad5672cba42fcce901b))
* **client:** estado da tela com um dono só ([9562109](https://github.com/loyal-io/specula/commit/95621094b75b83521691c5510ba0b5a783fba174))
* **client:** liga a busca no arquivo à tela ([68759a9](https://github.com/loyal-io/specula/commit/68759a9f989eafa8cc5455d27239725876e78685))
* **client:** liga o Tailwind e a fonte do código ([75957a8](https://github.com/loyal-io/specula/commit/75957a8b97575b2fb3381d7ecd437085164c3473))
* **client:** liga os atalhos de busca à tela ([3ad32b6](https://github.com/loyal-io/specula/commit/3ad32b61eece4a0b6408c93e7e4b39fa59dad0ad))
* **client:** pinta o realce da busca no código ([cddd08f](https://github.com/loyal-io/specula/commit/cddd08fca4962749912141dc2c6d08fb6ff73e41))
* **client:** pinta o realce da busca no Markdown renderizado ([c77ab44](https://github.com/loyal-io/specula/commit/c77ab44c9bf3d69d98601d4befe137bff94727a6))
* **client:** regras puras de tema, fonte e arquivo inicial ([c1fb371](https://github.com/loyal-io/specula/commit/c1fb3710c6ef860685dc11491fd066be2e7abddd))
* **client:** tamanho da fonte do código pelo teclado ([0ed919d](https://github.com/loyal-io/specula/commit/0ed919da4f9a82378c29e42f585e6980d03bd8ab))
* **client:** tema light/dark com contraste conferido ([77bc9d4](https://github.com/loyal-io/specula/commit/77bc9d40d3f7c06d7f054ecb837e71b33b13e643))
* **client:** tema que segue o Windows ou a escolha salva ([87ff601](https://github.com/loyal-io/specula/commit/87ff601b40c7901a8236933b8ee92303d5e8fcb8))
* **client:** usa logos por linguagem e por nome de pasta na árvore ([08c2c1f](https://github.com/loyal-io/specula/commit/08c2c1fc5c8eba849bb72e6a5d5be808691ae7a5))
* converte o Markdown em pedaços, também em segundo plano ([d2d2a49](https://github.com/loyal-io/specula/commit/d2d2a49c7c7fe9dd04defd82f069c607de2b6b2e))
* **desktop:** acha o server ao lado do exe e confere o Node ([681b897](https://github.com/loyal-io/specula/commit/681b897423dcae8256c4006028cd4945ed8e241c))
* **desktop:** configura o instalador NSIS do Windows ([83f4582](https://github.com/loyal-io/specula/commit/83f45825c423bb3b37981853ac3b09cf5d9e9450))
* **desktop:** cria a casca Tauri mínima com janela, diálogo e server ([5fbe34a](https://github.com/loyal-io/specula/commit/5fbe34ad8eaa33d0ee7bddbd7b89e7ea96fcfdce))
* **desktop:** instala o comando specula no PATH do usuário ([5088b92](https://github.com/loyal-io/specula/commit/5088b9271a54bae41ad05013c06b756fb4834f77))
* **desktop:** supervisiona o server e religa em porta nova ([ec36d80](https://github.com/loyal-io/specula/commit/ec36d80988db6cdf8431aa3498089ef0e08d3589))
* **desktop:** troca o ícone do app pelo símbolo do Specula ([e62883e](https://github.com/loyal-io/specula/commit/e62883e326eb8d9f30e8d54bc3177b04b500095f))
* **desktop:** usa o Node que vem ao lado do app ([399e4d2](https://github.com/loyal-io/specula/commit/399e4d2e61e564a67975eab6b778d84a31b81efc))
* filtra e agrupa mudanças da pasta ([c32155a](https://github.com/loyal-io/specula/commit/c32155a4b5e3979d5ff13e3652630cbdaeee41c7))
* gera o comando specula e o specula.cmd no build ([480047e](https://github.com/loyal-io/specula/commit/480047e0cf2c859df5ed6a28c9dd4a7b8b9ce6f4))
* ligar o ao vivo à tela com coloração em pedaços ([2b2e509](https://github.com/loyal-io/specula/commit/2b2e509477425bead7259c884cfcd54490ca196b))
* monta a tela do leitor ([ee081be](https://github.com/loyal-io/specula/commit/ee081beedd6913f2f843b2e0f66c304624343f0d))
* mostra a situação do ao vivo no rodapé e o aviso de apagado ([7035368](https://github.com/loyal-io/specula/commit/7035368586c36ec6ab8b3951ad59a5f57083eab0))
* mostra só as linhas visíveis e copia o arquivo todo com Ctrl+A ([3197901](https://github.com/loyal-io/specula/commit/3197901a4adf0e48d7d32a2270a33c3ccfd8dc76))
* observa a pasta e agrupa mudanças no server ([82876c3](https://github.com/loyal-io/specula/commit/82876c388ec5d8e67ea866c4e34c647cacb5b2b7))
* recolore só as linhas que mudaram ao atualizar o arquivo ([873d5f9](https://github.com/loyal-io/specula/commit/873d5f965859c72472990b0aed3bf1ad638be2fd))
* renderizar markdown e servir imagens locais no passo 5b ([dd8f0e1](https://github.com/loyal-io/specula/commit/dd8f0e1371ed42b55b9b5c2ed619c5040502a10a))
* **server:** aceita --app, porta do sistema e sai com a entrada padrão ([02891fc](https://github.com/loyal-io/specula/commit/02891fcf6904bfd8d085a95b3fe2e3eb27e31f45))
* **server:** acha o app ao lado do comando quando instalado ([dd5e8a2](https://github.com/loyal-io/specula/commit/dd5e8a22fb0007f03d9a6583d53913a657cd6666))
* **server:** entrega a tela pronta do build sem o Vite ([ffe22c7](https://github.com/loyal-io/specula/commit/ffe22c769f24aaf515e679be9de3f3e9509a91b9))
* **server:** lê em produção a versão gravada pelo build ([0f0c5fa](https://github.com/loyal-io/specula/commit/0f0c5fa5d0e46bae17ab7cf2c74e713646b3b6af))
* **shared:** adiciona contrato de eventos ao vivo ([c87bc5e](https://github.com/loyal-io/specula/commit/c87bc5e0ed9f37b4161e92df7db95d0e76e81f06))
* usa o símbolo novo nas telas de abrir e encerrar ([20aa814](https://github.com/loyal-io/specula/commit/20aa8147ded46015f1e4eaf0cd7f878e3dd917fa))
* versão, comando, tela embutida e memória no server ([b5c5bb6](https://github.com/loyal-io/specula/commit/b5c5bb6084cfa9c68cdfd97dbdbf7bb694095c18))


### Correções

* avisa quando a pasta ou o arquivo não abre e tenta de novo ([38aca4d](https://github.com/loyal-io/specula/commit/38aca4da17b84f4c3a15b5bcfc0ef97cafd11273))
* **client:** aumenta a altura do botão Copiar do Markdown ([dd87386](https://github.com/loyal-io/specula/commit/dd873862a8f064a0d2632315271799ebf1026e27))
* **client:** colore a linha inteira mesmo com o computador ocupado ([43bff90](https://github.com/loyal-io/specula/commit/43bff90fd8e0484a6f559dd22b8211367763e4e3))
* **client:** mantém marcado o arquivo aberto na árvore ([744b51b](https://github.com/loyal-io/specula/commit/744b51bbcdbe7596b4529863f911dd55b3b9b898))
* **client:** melhora o contraste do comentário no código do Markdown ([89953b6](https://github.com/loyal-io/specula/commit/89953b670e02a5e08293ee989994990048043344))
* **client:** mostra inteiro o anel de foco de Renderizado e Código ([a15f0f8](https://github.com/loyal-io/specula/commit/a15f0f8f094f278d067e1574a8cc2868751cf3fa))
* **client:** tira o vão acima do primeiro título do Markdown ([b4fd451](https://github.com/loyal-io/specula/commit/b4fd4510a824df3c129d1063d1e967ee46cd24a0))
* destaca o arquivo aberto na árvore nos dois temas ([7dbfc97](https://github.com/loyal-io/specula/commit/7dbfc97962152ee4fad6b346a67a1844845f9d8c))
* diminuir o lote de coloração para 4 linhas ([5180cad](https://github.com/loyal-io/specula/commit/5180cadc101e13c7b304e77bfa114018ac720507))
* fecha a busca com Esc em qualquer foco ([3c5401a](https://github.com/loyal-io/specula/commit/3c5401a4cd1e9d407b5ba58a0d645b3df459ea19))
* mantém o modo markdown quando o estado não o envia ([57e5c5c](https://github.com/loyal-io/specula/commit/57e5c5c662838d1f942f630bf8d514030b1fcf0e))
* mantém o nome da pasta visível ao rolar a árvore ([747941d](https://github.com/loyal-io/specula/commit/747941d43923f09d83df0864bb9a1e77850d5398))
* mostra na dica o nome inteiro de arquivos e pastas ([066b51c](https://github.com/loyal-io/specula/commit/066b51c5d6b90abe75d21367d6f2be6a237be959))
* padroniza as mensagens de erro em tom formal ([d0edd5f](https://github.com/loyal-io/specula/commit/d0edd5f7b3cfbb286a39ece24e0fc226948f8816))
* protege a renderização do markdown e o botão copiar ([86cf860](https://github.com/loyal-io/specula/commit/86cf860f03b75e18df0e81ceb9806e060bd21c93))
* recomeça o Markdown ao vivo sem fila e tira a cor de bloco enorme ([920b381](https://github.com/loyal-io/specula/commit/920b381c175a2c1dce1991e263288887990dbd04))
