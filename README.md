# wolf-like

A werewolf party game for the browser. Everyone plays on their own phone. The host can play along or run the game as a narrator.

**Play: https://seesee010.github.io/wolf-like/**

![Four phone screens: the village with its QR code, the role window, a night and a morning](docs/phones.png)

## How to play

1. One person opens a new village.
2. The others scan the QR code with their phone camera, or enter the five-character invite code.
3. With four people or more, the host starts the game.

You need 4 to 20 people. It works best with 7 or more in the same room. The host has to keep the page open, because the host's phone runs the game.

| Role | What it does |
| --- | --- |
| Werewolf | Picks a victim every night, together with the pack |
| Villager | Finds the werewolves |
| Seer | Learns every night whether one person is a werewolf |
| Witch | Has one healing and one poison potion |
| Hunter | Fires a last shot when dying |
| Cupid | Makes two people fall in love in the first night |
| Guard | Protects one person every night, never the same one twice in a row |

The game suggests roles that fit the size of the group. The host can change them.

### With a narrator

If the host prefers to run the game, there is a switch for it in the village: "I run the game". The host then does not play, but

- gives roles to players by tapping their names, or leaves it to chance,
- sees all roles and what everybody taps,
- starts every phase, without time limits,
- decides who dies after a night or a vote. The rules only make a suggestion,
- can declare anybody dead or alive at any time, change roles, and end the game.

**Everybody taps at night.** People in one room would notice who touches the phone. So villagers have a question to answer too: who do they distrust, who do they trust? If at least two people pick the same name, the village hears about it in the morning.

### Without phones

"Run it without phones" on the first screen opens a sheet for narrators whose group plays with cards or by word of mouth. It works on one device and needs no village.

- Type in the characters, real or made up. They are saved as a template in your browser, so you can use them again for every round.
- Give them roles, your own ones too, and mark one as the mayor.
- Set the day. Next to every name are buttons for what happened: killed by the werewolf, killed or healed by the witch, condemned by the village. Every entry can be taken back.
- The menu starts a new round with the same characters.

![The game on a desktop](docs/desktop.png)

## How it works

There is no game server. The host's browser runs the rules and sends every player only what that player may know. The phones talk to each other directly over WebRTC.

| File | Content |
| --- | --- |
| `js/engine.js` | The rules. Knows nothing about the page or the network |
| `js/host.js` | Seats, reconnecting, sending each player their view |
| `js/link.js` | WebRTC connections with PeerJS |
| `js/ui.js`, `js/scene.js` | The screens and the landscape |
| `js/narrator.js` | The screens of a host who runs the game |
| `js/sheet.js`, `js/sheet-ui.js` | The narrator's sheet for a game without phones |
| `js/i18n.js` | All texts in German and English |
| `js/main.js` | Ties everything together |

Good to know:

- **The broker.** To find each other, the phones use the free public server of [PeerJS](https://peerjs.com). It sees the invite code and the network addresses, but not the game. You can enter your own [PeerServer](https://github.com/peers/peerjs-server) in `js/config.js`.
- **Strict networks.** Some guest and company networks block direct connections. Being on the same Wi-Fi or on a phone hotspot helps.
- **Cheating.** The host's browser knows all roles. Host with somebody you trust not to open the developer tools.

## Development

You need Node 22 or newer. There is no build step.

```
npm install
npm start          # http://localhost:8080
npm test           # rules, seats, codes, texts
npx playwright install chromium
npm run test:e2e   # several real browsers play a full game
```

To publish your own copy: in the repository settings under **Pages**, choose "Deploy from a branch", then `main` and `/ (root)`.

See [CONTRIBUTING.md](CONTRIBUTING.md) before you open an issue or a pull request.

## License

[MIT](LICENSE). The libraries in `vendor/` are MIT too, the fonts in `fonts/` are under the SIL Open Font License.
