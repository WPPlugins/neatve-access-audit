<?php
/**
 * Colour parsing and WCAG contrast math.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Pure helpers, no WordPress dependencies, so they are easy to unit test.
 */
class NVAA_Contrast {

	/**
	 * CSS named colours most often used in editor content.
	 *
	 * @var array<string,string>
	 */
	private static $named = array(
		'black'   => '000000',
		'white'   => 'ffffff',
		'red'     => 'ff0000',
		'green'   => '008000',
		'blue'    => '0000ff',
		'yellow'  => 'ffff00',
		'orange'  => 'ffa500',
		'purple'  => '800080',
		'gray'    => '808080',
		'grey'    => '808080',
		'silver'  => 'c0c0c0',
		'maroon'  => '800000',
		'navy'    => '000080',
		'teal'    => '008080',
		'olive'   => '808000',
		'lime'    => '00ff00',
		'aqua'    => '00ffff',
		'cyan'    => '00ffff',
		'fuchsia' => 'ff00ff',
		'magenta' => 'ff00ff',
		'pink'    => 'ffc0cb',
		'brown'   => 'a52a2a',
		'gold'    => 'ffd700',
		'beige'   => 'f5f5dc',
		'ivory'   => 'fffff0',
		'khaki'   => 'f0e68c',
		'salmon'  => 'fa8072',
		'tomato'  => 'ff6347',
		'coral'   => 'ff7f50',
		'crimson' => 'dc143c',
		'indigo'  => '4b0082',
		'violet'  => 'ee82ee',
		'tan'     => 'd2b48c',
		'lightgray'  => 'd3d3d3',
		'lightgrey'  => 'd3d3d3',
		'darkgray'   => 'a9a9a9',
		'darkgrey'   => 'a9a9a9',
		'whitesmoke' => 'f5f5f5',
		'gainsboro'  => 'dcdcdc',
	);

	/**
	 * Parse a CSS colour into [r, g, b, a] with r/g/b 0-255 and a 0-1.
	 *
	 * @param string $value CSS colour value.
	 * @return array|null Null when the value is not a colour we understand.
	 */
	public static function parse( $value ) {
		$value = strtolower( trim( (string) $value ) );
		$value = preg_replace( '/\s*!important\s*$/', '', $value );

		if ( '' === $value || 'transparent' === $value ) {
			return 'transparent' === $value ? array( 0, 0, 0, 0.0 ) : null;
		}

		if ( isset( self::$named[ $value ] ) ) {
			$value = '#' . self::$named[ $value ];
		}

		if ( preg_match( '/^#([0-9a-f]{3,8})$/', $value, $m ) ) {
			$hex = $m[1];
			$len = strlen( $hex );
			if ( 3 === $len || 4 === $len ) {
				$expanded = '';
				for ( $i = 0; $i < $len; $i++ ) {
					$expanded .= $hex[ $i ] . $hex[ $i ];
				}
				$hex = $expanded;
				$len = strlen( $hex );
			}
			if ( 6 !== $len && 8 !== $len ) {
				return null;
			}
			$a = 8 === $len ? hexdec( substr( $hex, 6, 2 ) ) / 255 : 1.0;
			return array( hexdec( substr( $hex, 0, 2 ) ), hexdec( substr( $hex, 2, 2 ) ), hexdec( substr( $hex, 4, 2 ) ), (float) $a );
		}

		if ( preg_match( '/^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,\/]+([\d.]+%?))?\s*\)$/', $value, $m ) ) {
			$channels = array();
			for ( $i = 1; $i <= 3; $i++ ) {
				$c          = $m[ $i ];
				$channels[] = '%' === substr( $c, -1 ) ? (int) round( (float) $c * 2.55 ) : (int) round( (float) $c );
			}
			$a = 1.0;
			if ( isset( $m[4] ) && '' !== $m[4] ) {
				$a = '%' === substr( $m[4], -1 ) ? (float) $m[4] / 100 : (float) $m[4];
			}
			$channels = array_map(
				static function ( $c ) {
					return max( 0, min( 255, $c ) );
				},
				$channels
			);
			$channels[] = max( 0.0, min( 1.0, $a ) );
			return $channels;
		}

		return null;
	}

	/**
	 * Relative luminance as defined by WCAG.
	 *
	 * @param array $rgb [r, g, b].
	 * @return float
	 */
	public static function luminance( array $rgb ) {
		$lin = array();
		for ( $i = 0; $i < 3; $i++ ) {
			$c     = $rgb[ $i ] / 255;
			$lin[] = $c <= 0.04045 ? $c / 12.92 : pow( ( $c + 0.055 ) / 1.055, 2.4 );
		}
		return 0.2126 * $lin[0] + 0.7152 * $lin[1] + 0.0722 * $lin[2];
	}

	/**
	 * Contrast ratio between two parsed colours. Foreground alpha is
	 * composited over the background; a translucent background is
	 * composited over white, which is how most themes render content.
	 *
	 * @param array $fg Parsed foreground.
	 * @param array $bg Parsed background.
	 * @return float Ratio from 1 to 21.
	 */
	public static function ratio( array $fg, array $bg ) {
		$bg = self::flatten( $bg, array( 255, 255, 255 ) );
		$fg = self::flatten( $fg, $bg );

		$l1 = self::luminance( $fg );
		$l2 = self::luminance( $bg );
		if ( $l1 < $l2 ) {
			list( $l1, $l2 ) = array( $l2, $l1 );
		}
		return ( $l1 + 0.05 ) / ( $l2 + 0.05 );
	}

	/**
	 * Composite a colour with alpha over an opaque base.
	 *
	 * @param array $color Parsed colour.
	 * @param array $base  Opaque [r, g, b].
	 * @return array Opaque [r, g, b].
	 */
	private static function flatten( array $color, array $base ) {
		$a = isset( $color[3] ) ? $color[3] : 1.0;
		return array(
			$color[0] * $a + $base[0] * ( 1 - $a ),
			$color[1] * $a + $base[1] * ( 1 - $a ),
			$color[2] * $a + $base[2] * ( 1 - $a ),
		);
	}

	/**
	 * Convert a CSS font-size to pixels. Relative units assume a 16px root.
	 *
	 * @param string $value CSS font-size.
	 * @return float|null
	 */
	public static function font_size_px( $value ) {
		if ( ! preg_match( '/^([\d.]+)\s*(px|pt|em|rem|%)?$/', strtolower( trim( (string) $value ) ), $m ) ) {
			return null;
		}
		$n    = (float) $m[1];
		$unit = isset( $m[2] ) ? $m[2] : 'px';
		switch ( $unit ) {
			case 'pt':
				return $n * 4 / 3;
			case 'em':
			case 'rem':
				return $n * 16;
			case '%':
				return $n * 0.16;
			default:
				return $n;
		}
	}

	/**
	 * WCAG "large text": at least 24px, or at least 18.66px (14pt) and bold.
	 *
	 * @param float|null $px   Font size in pixels.
	 * @param bool       $bold Whether the text is bold.
	 * @return bool
	 */
	public static function is_large_text( $px, $bold ) {
		if ( null === $px ) {
			return false;
		}
		return $px >= 24 || ( $bold && $px >= 18.66 );
	}

	/**
	 * Closest text colour (same hue, changed lightness) that reaches the
	 * required ratio on the background. Tries darker and lighter and
	 * returns the one that changes the colour least.
	 *
	 * @param array $fg   Parsed foreground.
	 * @param array $bg   Parsed background.
	 * @param float $need Required ratio.
	 * @return string #rrggbb, or '' when nothing passes.
	 */
	public static function suggest( array $fg, array $bg, $need ) {
		$base = self::flatten( $bg, array( 255, 255, 255 ) );
		$fg   = self::flatten( $fg, $base );
		list( $h, $s, $l ) = self::rgb_to_hsl( $fg );

		$best  = '';
		$delta = 2.0;
		foreach ( array( -1, 1 ) as $dir ) {
			for ( $step = 1; $step <= 100; $step++ ) {
				$nl = $l + $dir * $step / 100;
				if ( $nl < 0 || $nl > 1 ) {
					break;
				}
				$rgb = self::hsl_to_rgb( $h, $s, $nl );
				if ( self::ratio( $rgb + array( 3 => 1.0 ), $base + array( 3 => 1.0 ) ) >= $need ) {
					if ( $step / 100 < $delta ) {
						$delta = $step / 100;
						$best  = self::to_hex( $rgb );
					}
					break;
				}
			}
		}
		return $best;
	}

	/**
	 * RGB (0-255) to HSL (0-1).
	 *
	 * @param array $rgb Colour.
	 * @return float[]
	 */
	private static function rgb_to_hsl( array $rgb ) {
		$r   = $rgb[0] / 255;
		$g   = $rgb[1] / 255;
		$b   = $rgb[2] / 255;
		$max = max( $r, $g, $b );
		$min = min( $r, $g, $b );
		$l   = ( $max + $min ) / 2;
		if ( $max === $min ) {
			return array( 0.0, 0.0, $l );
		}
		$d = $max - $min;
		$s = $l > 0.5 ? $d / ( 2 - $max - $min ) : $d / ( $max + $min );
		if ( $max === $r ) {
			$h = ( $g - $b ) / $d + ( $g < $b ? 6 : 0 );
		} elseif ( $max === $g ) {
			$h = ( $b - $r ) / $d + 2;
		} else {
			$h = ( $r - $g ) / $d + 4;
		}
		return array( $h / 6, $s, $l );
	}

	/**
	 * HSL (0-1) to RGB (0-255).
	 *
	 * @param float $h Hue.
	 * @param float $s Saturation.
	 * @param float $l Lightness.
	 * @return float[]
	 */
	private static function hsl_to_rgb( $h, $s, $l ) {
		if ( 0.0 === (float) $s ) {
			return array( $l * 255, $l * 255, $l * 255 );
		}
		$q = $l < 0.5 ? $l * ( 1 + $s ) : $l + $s - $l * $s;
		$p = 2 * $l - $q;
		return array(
			self::hue( $p, $q, $h + 1 / 3 ) * 255,
			self::hue( $p, $q, $h ) * 255,
			self::hue( $p, $q, $h - 1 / 3 ) * 255,
		);
	}

	/**
	 * HSL helper.
	 *
	 * @param float $p P.
	 * @param float $q Q.
	 * @param float $t T.
	 * @return float
	 */
	private static function hue( $p, $q, $t ) {
		if ( $t < 0 ) {
			++$t;
		}
		if ( $t > 1 ) {
			--$t;
		}
		if ( $t < 1 / 6 ) {
			return $p + ( $q - $p ) * 6 * $t;
		}
		if ( $t < 1 / 2 ) {
			return $q;
		}
		if ( $t < 2 / 3 ) {
			return $p + ( $q - $p ) * ( 2 / 3 - $t ) * 6;
		}
		return $p;
	}

	/**
	 * Format a parsed colour as #rrggbb for display.
	 *
	 * @param array $c Parsed colour.
	 * @return string
	 */
	public static function to_hex( array $c ) {
		return sprintf( '#%02x%02x%02x', (int) round( $c[0] ), (int) round( $c[1] ), (int) round( $c[2] ) );
	}
}
