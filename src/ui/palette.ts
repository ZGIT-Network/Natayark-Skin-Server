function rgb(hex: string): number[] { return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)); }
function mix(a: string, b: string, amount: number): string {
  const one = rgb(a), two = rgb(b);
  return '#' + one.map((channel, index) => Math.round(channel * (1 - amount) + two[index] * amount).toString(16).padStart(2, '0')).join('');
}
function luminance(color: string): number {
  return rgb(color).map(channel => channel / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
}
export function contrast(a: string, b: string): number { const one = luminance(a), two = luminance(b); return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05); }
function foreground(background: string): string {
  if (contrast('#17202e', background) >= 4.5) return '#17202e';
  return contrast('#ffffff', background) >= 4.5 ? '#ffffff' : '#000000';
}
function readable(color: string, background: string): string {
  const target = foreground(background);
  for (let amount = 0; amount <= 1; amount += 0.025) {
    const candidate = mix(color, target, amount);
    if (contrast(candidate, background) >= 4.5) return candidate;
  }
  return target;
}
export function paletteVariables(primary: string, background: string): Record<string, string> {
  const text = foreground(background);
  const candidate = mix(background, '#ffffff', text === '#ffffff' ? 0.045 : 0.84);
  const card = contrast(text, candidate) >= 4.5 ? candidate : background;
  const border = mix(background, text, 0.16), soft = mix(card, primary, 0.10);
  const brand = readable(primary, card);
  return {
    background, foreground: text, card, 'card-foreground': text, popover: card, 'popover-foreground': text,
    primary, 'primary-foreground': foreground(primary), secondary: soft, 'secondary-foreground': text,
    muted: mix(card, text, 0.045), 'muted-foreground': readable(mix(card, text, 0.58), card),
    accent: soft, 'accent-foreground': text, border, input: border, ring: brand,
    brand, 'brand-strong': brand, 'brand-foreground': foreground(primary), 'brand-soft': soft,
    sidebar: mix(background, primary, 0.055), 'sidebar-foreground': readable(mix(background, text, 0.7), background), 'sidebar-border': border,
  };
}
