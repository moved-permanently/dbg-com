/**
 * The media library's albums as www draws them (order 143): a list of albums in a row takes white
 * and light grey bands by turns, from white; an album whose header section comes right after
 * another album sits close under it. Each album is two sections: its header, then its block.
 * @param {string[]} kinds one per section of main: 'album' (holds an album block) or 'other'
 * @returns {Array<null|{band: string, follows: boolean, followed: boolean}>} per section
 */
export function albumBands(kinds) {
  const list = kinds || [];
  const out = list.map(() => null);
  let turn = 0;
  list.forEach((kind, i) => {
    if (kind !== 'album') return;
    const follows = i >= 2 && list[i - 1] !== 'album' && list[i - 2] === 'album';
    turn = follows ? turn + 1 : 0;
    out[i] = { band: turn % 2 ? 'grey' : 'white', follows, followed: false };
    if (follows) out[i - 2].followed = true;
  });
  return out;
}

export default albumBands;
