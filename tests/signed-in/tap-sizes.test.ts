// @vitest-environment jsdom
/**
 * The tap-size list the signed-in picture run writes: what counts as a thing a finger presses, and how
 * big it is. jsdom lays nothing out, so each element here carries its size in data-size="<width>x<height>".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { smallTargets } from './tap-sizes';

const show = (html: string) => {
  document.body.innerHTML = html;
};

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [width, height] = (this.getAttribute('data-size') ?? '0x0').split('x').map(Number);
    return { width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('the tap-size list', () => {
  it('lists a control under 44px either way and leaves a full-size one out', () => {
    show(`
      <button data-size="43.17x44">On</button>
      <button data-size="120x44">Quiet hours</button>
      <a href="/x" data-size="60x30">Edit</a>
    `);
    expect(smallTargets()).toEqual(['43.2 x 44  button  On', '60 x 30  a  Edit']);
  });

  it('measures a choice by its label when the input itself is tucked out of sight', () => {
    show(`
      <label data-size="96x44"><input type="radio" data-size="1x1" /> Calm</label>
      <label data-size="38x44"><input type="radio" data-size="1x1" /> Dry</label>
      <label data-size="40x40"><input type="checkbox" data-size="40x40" style="opacity: 0" /> Mute</label>
    `);
    expect(smallTargets()).toEqual(['38 x 44  label  Dry', '40 x 40  label  Mute']);
  });

  it('lists a label once however many hidden inputs sit in it', () => {
    show('<label data-size="30x30"><input type="checkbox" data-size="1x1" /><input type="checkbox" data-size="1x1" /> Both</label>');
    expect(smallTargets()).toEqual(['30 x 30  label  Both']);
  });

  it('leaves out what no finger can reach: a keyboard-only skip link, hidden and inert things', () => {
    show(`
      <a href="#main" data-size="32x28" style="position: absolute; clip: rect(0px, 0px, 0px, 0px)">Skip to content</a>
      <input type="hidden" data-size="10x10" />
      <button data-size="20x20" style="display: none">Gone</button>
      <button data-size="20x20" style="visibility: hidden">Unseen</button>
      <div inert><button data-size="20x20">Behind a sheet</button></div>
      <div aria-hidden="true"><button data-size="20x20">Decoration</button></div>
      <input type="radio" data-size="1x1" />
    `);
    expect(smallTargets()).toEqual([]);
  });

  it('still lists a small input that is in plain sight, by its accessible name', () => {
    show('<input type="text" aria-label="Search a ticker" data-size="195x28" />');
    expect(smallTargets()).toEqual(['195 x 28  input  Search a ticker']);
  });
});
