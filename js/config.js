// How the phones find each other.
//
// The game itself runs directly between the phones. A small broker only
// introduces them to each other. An empty object means the free public PeerJS
// broker. To use your own (https://github.com/peers/peerjs-server):
//
//   export const BROKER = { host: 'peer.example.org', port: 443, path: '/', secure: true };
export const BROKER = {};

// Change this if you run a changed version of the game on the public broker,
// so that its codes do not mix with the ones of the original.
export const ROOM_PREFIX = 'wolf-like-1-';
