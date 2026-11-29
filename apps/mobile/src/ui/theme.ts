// Colours from the creature palette plus warm wood and gold for UI, matching the pixel-art style guide.
export const colors = {
  night: '#1F1724',
  nightSoft: '#3A2B3D',
  cream: '#F4FCFC',
  parchment: '#F1D6A3',
  woodLight: '#B07A4E',
  wood: '#8A5634',
  woodDark: '#4E2D1D',
  gold: '#E8B04A',
  goldLight: '#F6D67A',
  goldDark: '#9C6A1E',
  mint: '#83D8B7',
  danger: '#C8504A',
  muted: '#CDA99E',
};

export const tierColors: Record<string, string> = {
  common: '#C2C2B0',
  uncommon: '#83D8B7',
  rare: '#6195C1',
  epic: '#B07ADB',
  legendary: '#E8B04A',
};

/**
 * Two typefaces (style guide "type"): the pixel font for titles, names, buttons and big numbers,
 * a clean rounded face for sentences and small labels so they stay readable on a phone.
 */
export const font = {
  /** Body text, labels, inputs. */
  regular: 'Nunito_600SemiBold',
  /** Strong body text (emphasis inside sentences). */
  strong: 'Nunito_800ExtraBold',
  /** Pixel display face for big text that isn't bold. */
  display: 'PixelifySans_400Regular',
  /** Pixel display face: titles, names, buttons. */
  bold: 'PixelifySans_700Bold',
};
/** Body text never goes below this size (Nunito at 12 and under gets hard to read). */
export const MIN_BODY_SIZE = 13;
/** Non-bold text at this size or bigger uses the pixel display face. */
export const DISPLAY_SIZE = 20;
