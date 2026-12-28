# 🧽 LIMPEZES

FPS 3D Multiplayer em primeira pessoa, estética Pixel Art / Voxel, com produtos de limpeza como arsenal pesado. Feito com **Three.js** (cliente) e **Node.js + Express + Socket.io** (servidor/multiplayer).

## Estrutura do projeto

```
limpezes/
├── server.js              # servidor Express + Socket.io (salas, votos, dano, modos)
├── package.json
└── public/
    ├── index.html          # todos os ecrãs (menu, avatar, config, lobby, HUD)
    ├── style.css            # estética pixel
    ├── vendor/three/        # Three.js e PointerLockControls servidos localmente (sem depender de CDN externo)
    └── js/
        ├── main.js          # liga tudo (navegação, rede, estado)
        ├── engine.js         # motor 3D: câmara FPS, colisões, armas, granadas
        ├── weapons.js        # definições, skins e modelos voxel das 9 armas
        ├── hitbox.js         # hitboxes por parte do corpo (cabeça, tronco, braços, pernas)
        ├── avatar.js         # avatar "Among Us" pixelado + customização
        ├── maps.js           # geração dos 3 mapas (texturas NearestFilter)
        ├── bots.js           # IA básica para o modo Solo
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
| Clique Esquerdo | Disparar / Atacar |
| R | Recarregar |
| Clique Direito | Mira telescópica (Sniper Cotonete) |
| 1–9 ou Scroll | Trocar de arma |
| G | Equipar Granada Lixívia |
| H | Mostrar/esconder hitboxes |
| Tab | Placar |
| Esc | Pausa |

No telemóvel: joystick para andar, arrastar o dedo para olhar, botões para disparar, saltar, recarregar, trocar de arma e fazer zoom. O botão **⏸** abre a pausa.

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

No multijogador estão todas disponíveis.

## Modos de jogo

- **FFA** — Todos contra Todos
- **TDM** — 2 Equipas (Azul vs Vermelho)
- **FFA4** — 4 Equipas (Azul/Vermelho/Verde/Amarelo)
- **Juggernaut** — Todos vs o Chefe da Sujidade (gigante, 500 de vida)
- **Infeção** — Um Infetado com Martelo Esfregona converte quem elimina

Bom jogo, e lembra-te: a sujidade não se limpa sozinha. 🧴
