# 🧽 LIMPEZES

FPS 3D Multiplayer em primeira pessoa, estética Pixel Art / Voxel, com produtos de limpeza como arsenal pesado. Feito com **Three.js** (cliente) e **Node.js + Express + Socket.io** (servidor/multiplayer).

## Estrutura do projeto

```
limpezes/
├── server.js              # Express + Socket.io: salas, votação em duas rondas, partida
├── package.json
└── public/
    ├── index.html          # todos os ecrãs (menu, avatar, config, solo, lobby, HUD, loja, fim)
    ├── style.css
    ├── vendor/three/        # Three.js e PointerLockControls servidos localmente
    └── js/
        ├── rules.mjs         # regras de todos os modos (usadas pelo servidor E pelo Solo)
        ├── mapdata.mjs       # geometria dos mapas, spawns, sumos, geradores, vendedores
        ├── physics.mjs       # colisões (paredes, móveis, jogadores, bots, blocos)
        ├── nav.mjs           # caminhos dos bots
        ├── hudtext.mjs       # texto do objetivo no topo do ecrã
        ├── main.js           # menus, rede, lobby e controlos táteis
        ├── engine.js         # motor da partida (câmara FPS, armas, eventos)
        ├── session.js        # quem decide as regras: o browser (Solo) ou o servidor (online)
        ├── bots.js           # IA do modo Solo
        ├── maps.js           # constrói o mapa em 3D (texturas NearestFilter)
        ├── textures.js       # texturas pixeladas
        ├── objectives.js     # sumos, geradores, vendedores, zona do balde, maré
        ├── actors.js         # os outros jogadores e bots no mundo
        ├── avatar.js         # boneco pixelado + customização
        ├── viewmodel.js      # arma nas mãos e corpo em 1ª pessoa
        ├── weapons.js        # armas, skins e modelos voxel
        ├── hitbox.js         # hitboxes por parte do corpo
        ├── effects.js        # balas, granadas, rolos, explosões
        ├── minimap.js
        ├── ui.js             # DOM: menus, HUD, lobby, votação
        └── network.js        # wrapper do socket.io-client
```

> **Nota:** o Three.js é servido a partir de `public/vendor/three/` (copiado do pacote npm `three`), em vez de um CDN externo como o unpkg. Isto evita falhas de carregamento em redes que bloqueiem CDNs e torna o deploy no Render mais previsível.

## Correr localmente

```bash
npm install
npm start
```

Abre `http://localhost:3000`. Abre num segundo separador/navegador para testar o multiplayer localmente (duas ligações = dois jogadores).

## Publicar no GitHub

O teu repositório já existe em `https://github.com/1234gabiy-sketch/limpezes`. A partir da pasta do projeto:

```bash
cd limpezes
git init
git add .
git commit -m "LIMPEZES: FPS 3D multiplayer completo"
git branch -M main
git remote add origin https://github.com/1234gabiy-sketch/limpezes.git
git push -u origin main
```

Se o repositório remoto já tiver ficheiros (README inicial, licença, etc.), faz primeiro:

```bash
git pull origin main --allow-unrelated-histories
# resolve conflitos se aparecerem, depois:
git push -u origin main
```

## Publicar no Render.com (Web Service, Node.js)

1. Entra em [render.com](https://render.com) e faz login (podes usar a conta GitHub).
2. **New +** → **Web Service**.
3. Liga a conta GitHub (se ainda não estiver ligada) e escolhe o repositório `1234gabiy-sketch/limpezes`.
4. Configura o serviço:
   - **Name:** `limpezes` (ou o que quiseres)
   - **Region:** a mais próxima de ti
   - **Branch:** `main`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free (ou outro, conforme necessidade)
5. Não são necessárias variáveis de ambiente obrigatórias — o servidor usa `process.env.PORT`, que o Render define automaticamente. Se quiseres fixar algo, podes adicionar `NODE_VERSION=18` em Environment.
6. Clica **Create Web Service**. O Render vai fazer `npm install` e depois `npm start`.
7. Quando o deploy terminar, o jogo fica acessível no URL que o Render atribui (algo como `https://limpezes.onrender.com`).

### Notas importantes para o Render

- O Socket.io usa WebSockets — o Render Web Services (planos Free e pagos) suportam WebSockets nativamente, não precisas de configuração extra.
- No plano Free, o serviço "adormece" após inatividade; o primeiro acesso depois disso demora alguns segundos a acordar (normal).
- Cada sala multiplayer vive em memória no processo Node — se o Render reiniciar a instância (deploy novo, restart automático), as salas ativas perdem-se e os jogadores têm de criar sala de novo. Para um jogo deste porte é perfeitamente aceitável.

## Controlos

| Tecla | Ação |
|---|---|
| WASD | Mover |
| Rato | Olhar |
| Espaço | Saltar |
| Shift | Correr |
| Clique Esquerdo | Disparar / Atacar / Colocar bloco |
| R | Recarregar |
| Clique Direito | Mira telescópica (Sniper Cotonete) |
| 1–9 ou Scroll | Trocar de arma |
| B ou 0 | Blocos de esponja (JuiceWars) |
| G | Granada Lixívia |
| E | Loja (quando estás ao pé do balcão) |
| C | Descer (a assistir, depois de eliminado) |
| H | Mostrar/esconder hitboxes |
| Tab | Placar |
| Esc | Pausa |

No telemóvel: joystick para andar, arrastar o dedo para olhar, botões para disparar, saltar, recarregar, trocar de arma, blocos, loja e zoom. O botão **⏸** abre a pausa.

## Dano por parte do corpo

Toda a gente tem 100 de vida. Com a arma normal (.38 Limpa-Vidros) bastam **2 tiros na cabeça**, ou **5 no tronco, braços ou pernas**. As outras armas seguem a mesma regra: na cabeça fazem 2,5x o dano. Chapéus e acessórios não aumentam a hitbox.

## Armas

| Tecla | Arma | Preço no Solo |
|---|---|---|
| 1 | .38 Limpa-Vidros | grátis |
| 2 | AK-Perfume | $150 |
| 3 | Caçadeira Desentupidor | $120 |
| 4 | Granada Lixívia | $90 |
| 5 | Martelo Esfregona | grátis |
| 6 | Aspirador Turbo | $180 |
| 7 | Sniper Cotonete | $220 |
| 8 | Bazuca Rolo | $280 |
| 9 | Vassoura Katana | $70 |

No online estão todas disponíveis (menos no JuiceWars, onde se compram com moedas, e na Corrida ao Armário).
A loja do Solo existe em FFA, equipas e Um contra Todos com "Armas: Todas".

## Modos de jogo

| Modo | Como se ganha | Sub-modos a votar |
|---|---|---|
| Todos contra Todos | 20 eliminações (15 no Solo) ou ser o último | respawn · armas · mutador |
| 2 Equipas | 25 eliminações (20 no Solo) ou última equipa de pé | respawn · armas · mutador |
| 4 Equipas | igual, uma equipa em cada canto | respawn · armas · mutador |
| Um contra Todos | o sozinho contra o resto | juggernaut ou casual · respawn · armas · mutador |
| JuiceWars 🧃 | entornar os sumos e limpar as equipas | 2 ou 4 equipas · geradores · mutador |
| Infeção 🦠 | infetar toda a gente / sobreviver 3 minutos | mutador |
| Corrida ao Armário 🔫 | uma eliminação por arma, acaba no martelo | mutador |
| Rei do Balde 🪣 | 60 pontos sozinho no centro | cada um por si ou 2 equipas · mutador |

- **Sem respawn:** uma vida, e uma maré de lixívia fecha o mapa. No Um contra Todos casual o sozinho tem **3 vidas**.
- **Juggernaut:** 500 de vida. **Casual:** o sozinho é igual aos outros.
- **Armas:** todas, só pistola, só sniper, só corpo a corpo ou só explosivos.
- **Mutadores:** normal, gravidade da lua, turbo, cabeça de vidro, esponja (2× vida).
- Cada jogador tem o seu spawn; nas equipas, cada equipa nasce no seu lado.

### JuiceWars

É o Bed Wars com sumo: cada equipa tem uma ilha, um sumo, um gerador de moedas e um vendedor. Enquanto o sumo estiver de pé, reapareces. Compra blocos, faz pontes, rebenta o sumo dos outros e limpa quem sobrar. Cair no ralo elimina.

## Votação online

Com 2 ou mais jogadores na sala começa a votação: primeiro **mapa e modo**, depois os **sub-modos** do modo que ganhou.

Bom jogo, e lembra-te: a sujidade não se limpa sozinha. 🧴
