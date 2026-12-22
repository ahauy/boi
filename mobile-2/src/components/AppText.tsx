import React from 'react';
import { Platform, StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { MAX_FONT_SCALE } from '../theme';
import { useFontScale } from '../lib/fontScale';

/**
 * Text tôn trọng Dynamic Type nhưng có trần MAX_FONT_SCALE. React Native tự scale lineHeight theo
 * hệ số chữ, nên không nhân thêm (nhân nữa thành 1.3 × 1.3, đẩy nội dung ra ngoài màn hình).
 * Riêng Android (RN 0.88, TextAttributeProps.lineHeight) bỏ qua maxFontSizeMultiplier cho lineHeight,
 * nên khi hệ số máy vượt trần thì thu lineHeight lại cho khớp cỡ chữ.
 */
export default function Text({ style, maxFontSizeMultiplier = MAX_FONT_SCALE, allowFontScaling, ...rest }: TextProps) {
  const fontScale = useFontScale();
  const cap = maxFontSizeMultiplier && maxFontSizeMultiplier >= 1 ? maxFontSizeMultiplier : fontScale;
  const overCap = Platform.OS === 'android' && allowFontScaling !== false && fontScale > cap + 0.01;
  const flattened = overCap ? (StyleSheet.flatten(style) as TextStyle | undefined) : undefined;
  const cappedLineHeight =
    flattened?.lineHeight && flattened.lineHeight > 0 ? { lineHeight: (flattened.lineHeight * cap) / fontScale } : null;

  return (
    <RNText
      {...rest}
      allowFontScaling={allowFontScaling}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={cappedLineHeight ? [style, cappedLineHeight] : style}
    />
  );
}
