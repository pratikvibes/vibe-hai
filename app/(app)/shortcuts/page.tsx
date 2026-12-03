'use client';
import { useTitle } from '@/components/AppProvider';

const K = [
  [['Space'], 'Play or pause'],
  [['Shift', '→'], 'Next song'],
  [['Shift', '←'], 'Previous song (restarts the song after 5 seconds)'],
  [['L'], 'Like the current song'],
  [['/'], 'Focus the search box'],
  [['←', '→'], 'On the seek bar: back or forward 5 seconds'],
] as const;

export default function Shortcuts() {
  useTitle('Keyboard shortcuts · Vibe Hai');
  return (
    <>
      <h1 className="title">Keyboard shortcuts</h1>
      <p className="mute note-phone">Shortcuts need a keyboard.</p>
      <table className="keys">
        <tbody>
          {K.map(([k, d]) => <tr key={d}><th scope="row">{k.map((x, i) => <span key={x}>{i > 0 && ' + '}<kbd>{x}</kbd></span>)}</th><td>{d}</td></tr>)}
        </tbody>
      </table>
    </>
  );
}
