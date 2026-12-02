<?php
/**
 * HTML accessibility scanner.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Runs every rule over a fragment of rendered HTML.
 *
 * The scanner only depends on PHP's DOM extension and the NVAA_Contrast /
 * NVAA_Rules helpers, so it can run on post content, a widget, or any HTML.
 */
class NVAA_Scanner {

	/**
	 * Theme colour palette, slug => CSS colour.
	 *
	 * @var array<string,string>
	 */
	private $palette = array();

	/**
	 * Theme default text colour, if the theme declares one.
	 *
	 * @var array|null
	 */
	private $default_fg = null;

	/**
	 * Theme default background colour, if the theme declares one.
	 *
	 * @var array|null
	 */
	private $default_bg = null;

	/**
	 * Rule ids to skip.
	 *
	 * @var string[]
	 */
	private $disabled = array();

	/**
	 * Extra vague link phrases from settings.
	 *
	 * @var string[]
	 */
	private $extra_vague = array();

	/**
	 * Simple selectors (tag, .class, #id) whose content is not checked.
	 *
	 * @var string[]
	 */
	private $exclude = array();

	/**
	 * Word count above which content should have headings. 0 turns it off.
	 *
	 * @var int
	 */
	private $min_words_headings = 300;

	/**
	 * Current document.
	 *
	 * @var DOMDocument
	 */
	private $dom;

	/**
	 * Current XPath helper.
	 *
	 * @var DOMXPath
	 */
	private $xpath;

	/**
	 * Collected issues.
	 *
	 * @var array
	 */
	private $issues = array();

	/**
	 * Link texts that say nothing about the destination, in several languages.
	 *
	 * @var string[]
	 */
	private static $vague_links = array(
		'click here', 'click', 'here', 'read more', 'more', 'learn more', 'link', 'this', 'this link',
		'continue', 'continue reading', 'details', 'more info', 'more information', 'go', 'see more',
		'tıklayın', 'tıkla', 'buraya tıklayın', 'buraya tıkla', 'buradan', 'burada', 'buraya', 'devamı',
		'devamını oku', 'devamını okuyun', 'daha fazla', 'detaylar', 'detay', 'incele', 'bağlantı', 'link için tıklayın',
		'hier', 'hier klicken', 'mehr', 'weiterlesen', 'mehr erfahren',
		'aquí', 'haga clic aquí', 'leer más', 'más', 'más información',
		'ici', 'cliquez ici', 'en savoir plus', 'lire la suite', 'plus',
	);

	/**
	 * Phrases that announce a link opens a new tab or window.
	 *
	 * @var string[]
	 */
	private static $new_window_hints = array(
		'new tab', 'new window', 'opens in', 'external', 'yeni sekme', 'yeni pencere', 'yeni sekmede',
		'neuen tab', 'neues fenster', 'nueva pestaña', 'nueva ventana', 'nouvel onglet', 'nouvelle fenêtre',
	);

	/**
	 * Generic alt texts that describe nothing.
	 *
	 * @var string[]
	 */
	private static $placeholder_alts = array(
		'image', 'img', 'photo', 'picture', 'pic', 'graphic', 'icon', 'logo', 'banner', 'untitled', 'placeholder',
		'resim', 'görsel', 'gorsel', 'fotoğraf', 'fotograf', 'foto', 'bild', 'imagen', 'foto', 'alt', 'alt text',
	);

	/**
	 * Constructor.
	 *
	 * @param array $options {
	 *     Optional settings.
	 *
	 *     @type array    $palette    Theme colour slugs => CSS colours.
	 *     @type string   $default_fg Theme text colour.
	 *     @type string   $default_bg Theme background colour.
	 *     @type string[] $disabled   Rule ids to skip.
	 * }
	 */
	public function __construct( array $options = array() ) {
		if ( ! empty( $options['palette'] ) && is_array( $options['palette'] ) ) {
			$this->palette = $options['palette'];
		}
		if ( ! empty( $options['default_fg'] ) ) {
			$this->default_fg = $this->resolve_color( $options['default_fg'] );
		}
		if ( ! empty( $options['default_bg'] ) ) {
			$this->default_bg = $this->resolve_color( $options['default_bg'] );
		}
		if ( ! empty( $options['disabled'] ) && is_array( $options['disabled'] ) ) {
			$this->disabled = $options['disabled'];
		}
		if ( ! empty( $options['extra_vague'] ) && is_array( $options['extra_vague'] ) ) {
			foreach ( $options['extra_vague'] as $phrase ) {
				$phrase = $this->normalize( $phrase );
				if ( '' !== $phrase ) {
					$this->extra_vague[] = $phrase;
				}
			}
		}
		if ( ! empty( $options['exclude'] ) && is_array( $options['exclude'] ) ) {
			foreach ( $options['exclude'] as $sel ) {
				$sel = trim( (string) $sel );
				if ( preg_match( '/^[.#]?[A-Za-z][\w-]*$/', $sel ) ) {
					$this->exclude[] = $sel;
				}
			}
		}
		if ( isset( $options['min_words_headings'] ) ) {
			$this->min_words_headings = max( 0, (int) $options['min_words_headings'] );
		}
	}

	/**
	 * Built-in vague link phrases plus the site's own.
	 *
	 * @return string[]
	 */
	private function vague_links() {
		return array_merge( self::$vague_links, $this->extra_vague );
	}

	/**
	 * Scan an HTML fragment.
	 *
	 * @param string $html Rendered HTML.
	 * @return array List of issues.
	 */
	public function scan( $html ) {
		$this->issues = array();
		$html         = (string) $html;

		if ( '' === trim( $html ) ) {
			return array();
		}

		$this->dom = new DOMDocument();
		$previous  = libxml_use_internal_errors( true );
		$this->dom->loadHTML(
			'<?xml encoding="UTF-8"><!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div id="nvaa-root">' . $html . '</div></body></html>',
			LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_NONET
		);
		libxml_clear_errors();
		libxml_use_internal_errors( $previous );

		$this->xpath = new DOMXPath( $this->dom );
		$this->remove_excluded();

		$this->check_images();
		$this->check_links();
		$this->check_headings();
		$this->check_structure();
		$this->check_buttons();
		$this->check_form_fields();
		$this->check_iframes();
		$this->check_tables();
		$this->check_media();
		$this->check_aria();
		$this->check_contrast();

		return array_map(
			static function ( $issue ) {
				unset( $issue['base'] );
				return $issue;
			},
			$this->issues
		);
	}

	/* ------------------------------------------------------------------ */
	/* Checks                                                              */
	/* ------------------------------------------------------------------ */

	/**
	 * Images: missing, placeholder or overlong alt text.
	 */
	private function check_images() {
		foreach ( $this->query( '//img' ) as $img ) {
			if ( $this->is_hidden( $img ) || in_array( strtolower( $img->getAttribute( 'role' ) ), array( 'presentation', 'none' ), true ) ) {
				continue;
			}

			$context = $this->image_context( $img );

			if ( ! $img->hasAttribute( 'alt' ) ) {
				if ( '' !== $this->attr_name( $img ) ) {
					continue; // Named with aria-label / aria-labelledby.
				}
				$this->add( 'img-alt-missing', $img, '', $context );
				continue;
			}

			$alt = trim( $img->getAttribute( 'alt' ) );
			if ( '' === $alt ) {
				continue; // Decorative, intentionally empty.
			}

			if ( $this->looks_like_placeholder_alt( $alt, $img->getAttribute( 'src' ) ) ) {
				/* translators: %s: the alt text found on the image. */
				$this->add( 'img-alt-filename', $img, sprintf( __( 'Current alt: "%s"', 'neatve-access-audit' ), $this->truncate( $alt, 60 ) ), $context );
			} elseif ( $this->strlen( $alt ) > 150 ) {
				/* translators: %d: number of characters. */
				$this->add( 'img-alt-long', $img, sprintf( __( '%d characters', 'neatve-access-audit' ), $this->strlen( $alt ) ), $context );
			}

			$caption = $this->caption_of( $img );
			if ( '' !== $caption && $this->normalize( $caption ) === $this->normalize( $alt ) ) {
				/* translators: %s: the alt text found on the image. */
				$this->add( 'img-alt-redundant', $img, sprintf( __( 'Alt and caption: "%s"', 'neatve-access-audit' ), $this->truncate( $alt, 60 ) ), $context );
			}
		}
	}

	/**
	 * Links: empty, vague, or opening a new window silently.
	 */
	private function check_links() {
		$previous      = null;
		$previous_href = '';

		foreach ( $this->query( '//a[@href]' ) as $a ) {
			if ( $this->is_hidden( $a ) ) {
				continue;
			}

			$href = trim( $a->getAttribute( 'href' ) );
			$name = $this->accessible_name( $a );

			// Adjacent links to the same address (image link + text link).
			if ( $previous && '' !== $href && '#' !== $href[0] && $href === $previous_href && $this->are_adjacent( $previous, $a ) ) {
				$this->add( 'link-redundant', $a, $this->href_hint( $a ) );
			}
			$previous      = $a;
			$previous_href = $href;

			if ( '' === $name ) {
				$this->add( 'link-empty', $a, $this->href_hint( $a ) );
				continue;
			}

			$normalized = $this->normalize( $name );
			if ( $this->in_list( $normalized, $this->vague_links() ) ) {
				/* translators: %s: link text. */
				$this->add( 'link-vague', $a, sprintf( __( 'Link text: "%s"', 'neatve-access-audit' ), $this->truncate( $name, 60 ) ) );
			} elseif ( preg_match( '#^(https?://|www\.)\S{12,}$#i', $name ) ) {
				/* translators: %s: link text. */
				$this->add( 'link-url-text', $a, sprintf( __( 'Link text: "%s"', 'neatve-access-audit' ), $this->truncate( $name, 60 ) ) );
			}

			if ( '_blank' === strtolower( $a->getAttribute( 'target' ) ) && ! $this->mentions_new_window( $a, $name ) ) {
				$this->add( 'link-new-window', $a, $this->href_hint( $a ) );
			}

			$ext = $this->file_extension( $href );
			if ( '' !== $ext && false === strpos( $this->lower( $name . ' ' . $a->getAttribute( 'title' ) ), $ext ) ) {
				/* translators: %s: file extension such as PDF. */
				$this->add( 'link-file', $a, sprintf( __( 'Links to a %s file', 'neatve-access-audit' ), strtoupper( $ext ) ) );
			}
		}
	}

	/**
	 * Headings: empty, skipped levels, H1 in content.
	 */
	private function check_headings() {
		$previous = 1; // The theme normally prints the post title as H1.

		foreach ( $this->query( '//h1|//h2|//h3|//h4|//h5|//h6' ) as $h ) {
			if ( $this->is_hidden( $h ) ) {
				continue;
			}
			$level = (int) substr( $h->nodeName, 1 );

			if ( '' === $this->accessible_name( $h ) ) {
				/* translators: %d: heading level. */
				$this->add( 'heading-empty', $h, sprintf( __( 'Empty H%d', 'neatve-access-audit' ), $level ) );
				continue;
			}

			if ( 1 === $level ) {
				$this->add( 'heading-h1', $h );
			} elseif ( $level > $previous + 1 ) {
				/* translators: 1: previous heading level, 2: this heading level. */
				$this->add( 'heading-skip', $h, sprintf( __( 'Jumps from H%1$d to H%2$d', 'neatve-access-audit' ), $previous, $level ) );
			}

			$previous = $level;
		}
	}

	/**
	 * Buttons without a name.
	 */
	private function check_buttons() {
		foreach ( $this->query( '//button|//*[@role="button"][not(self::a) and not(self::button)]' ) as $btn ) {
			if ( $this->is_hidden( $btn ) ) {
				continue;
			}
			if ( '' === $this->accessible_name( $btn ) ) {
				$this->add( 'button-empty', $btn );
			}
		}
	}

	/**
	 * Form controls without a label.
	 */
	private function check_form_fields() {
		$skip_types = array( 'hidden', 'submit', 'button', 'reset' );

		foreach ( $this->query( '//input|//select|//textarea' ) as $field ) {
			if ( $this->is_hidden( $field ) ) {
				continue;
			}
			$type = strtolower( $field->getAttribute( 'type' ) );
			if ( 'input' === $field->nodeName && in_array( $type, $skip_types, true ) ) {
				continue;
			}
			if ( 'input' === $field->nodeName && 'image' === $type ) {
				if ( '' === trim( $field->getAttribute( 'alt' ) ) && '' === $this->attr_name( $field ) ) {
					$this->add( 'form-label', $field, __( 'Image button needs alt text', 'neatve-access-audit' ) );
				}
				continue;
			}

			if ( $this->field_has_label( $field ) ) {
				continue;
			}

			$detail = '';
			if ( '' !== trim( $field->getAttribute( 'placeholder' ) ) ) {
				/* translators: %s: placeholder text. */
				$detail = sprintf( __( 'Only a placeholder: "%s"', 'neatve-access-audit' ), $this->truncate( $field->getAttribute( 'placeholder' ), 40 ) );
			}
			$this->add( 'form-label', $field, $detail );
		}
	}

	/**
	 * Iframes without a title.
	 */
	private function check_iframes() {
		foreach ( $this->query( '//iframe' ) as $frame ) {
			if ( $this->is_hidden( $frame ) ) {
				continue;
			}
			if ( '' === trim( $frame->getAttribute( 'title' ) ) && '' === $this->attr_name( $frame ) ) {
				$this->add( 'iframe-title', $frame, $this->host_of( $frame->getAttribute( 'src' ) ) );
			}
		}
	}

	/**
	 * Data tables without headers.
	 */
	private function check_tables() {
		foreach ( $this->query( '//table' ) as $table ) {
			if ( $this->is_hidden( $table ) || in_array( strtolower( $table->getAttribute( 'role' ) ), array( 'presentation', 'none' ), true ) ) {
				continue;
			}
			$headers = $this->xpath->query( './/th|.//*[@role="columnheader" or @role="rowheader"]', $table );
			if ( $headers && 0 === $headers->length ) {
				$rows = $this->xpath->query( './/tr', $table );
				if ( $rows && $rows->length > 1 ) {
					$this->add( 'table-headers', $table );
				}
			}
		}
	}

	/**
	 * Autoplaying audio and videos without captions.
	 */
	private function check_media() {
		foreach ( $this->query( '//audio[@autoplay]' ) as $audio ) {
			$this->add( 'media-autoplay', $audio );
		}

		foreach ( $this->query( '//video' ) as $video ) {
			if ( $this->is_hidden( $video ) ) {
				continue;
			}
			$muted    = $video->hasAttribute( 'muted' );
			$autoplay = $video->hasAttribute( 'autoplay' );

			if ( $autoplay && ! $muted ) {
				$this->add( 'media-autoplay', $video );
			}

			// A muted autoplaying video is a background loop, which has no speech.
			if ( $autoplay && $muted ) {
				continue;
			}

			$tracks = $this->xpath->query( './/track[@kind="captions" or @kind="subtitles"]', $video );
			if ( $tracks && 0 === $tracks->length ) {
				$this->add( 'video-captions', $video );
			}
		}
	}

	/**
	 * Text contrast, where colours are set inline or by theme palette classes.
	 */
	private function check_contrast() {
		$reported = array();

		foreach ( $this->query( '//*[@id="nvaa-root"]//*' ) as $el ) {
			if ( in_array( $el->nodeName, array( 'script', 'style', 'svg', 'img', 'br', 'hr', 'iframe', 'video', 'audio' ), true ) ) {
				continue;
			}
			if ( ! $this->has_direct_text( $el ) || $this->is_hidden( $el ) ) {
				continue;
			}

			$fg_info = $this->find_color( $el, 'fg' );
			$bg_info = $this->find_color( $el, 'bg' );

			// Only judge text where the content itself set a colour; theme
			// defaults alone are the theme's responsibility.
			if ( ! $fg_info['explicit'] && ! $bg_info['explicit'] ) {
				continue;
			}
			if ( $bg_info['unknown'] || null === $fg_info['color'] || null === $bg_info['color'] ) {
				continue;
			}

			$fg    = $fg_info['color'];
			$bg    = $bg_info['color'];
			$ratio = NVAA_Contrast::ratio( $fg, $bg );
			$large = NVAA_Contrast::is_large_text( $this->font_size( $el ), $this->is_bold( $el ) );
			$need  = $large ? 3.0 : 4.5;
			$rule  = 'contrast-low';

			if ( $ratio + 0.005 >= $need ) {
				$need = $large ? 4.5 : 7.0;
				$rule = 'contrast-enhanced';
				if ( $ratio + 0.005 >= $need || in_array( $rule, $this->disabled, true ) ) {
					continue;
				}
			}

			$pair = $rule . NVAA_Contrast::to_hex( $fg ) . '|' . NVAA_Contrast::to_hex( $bg );
			if ( $this->ancestor_reported( $el, $pair, $reported ) ) {
				continue;
			}
			$reported[] = array( $el, $pair );

			$suggest = NVAA_Contrast::suggest( $fg, $bg, $need );

			$this->add(
				$rule,
				$el,
				sprintf(
					/* translators: 1: actual ratio, 2: required ratio, 3: text colour, 4: background colour. */
					__( 'Ratio %1$s:1, needs %2$s:1 (text %3$s on %4$s)', 'neatve-access-audit' ),
					number_format( floor( $ratio * 100 ) / 100, 2 ),
					number_format( $need, 1 ),
					NVAA_Contrast::to_hex( $fg ),
					NVAA_Contrast::to_hex( $bg )
				),
				array(
					'ratio'    => round( $ratio, 2 ),
					'required' => $need,
					'fg'       => NVAA_Contrast::to_hex( $fg ),
					'bg'       => NVAA_Contrast::to_hex( $bg ),
					'suggest'  => $suggest,
				)
			);
		}
	}

	/**
	 * Long texts without headings, fake lists and justified text.
	 */
	private function check_structure() {
		// Long content without any heading.
		if ( $this->min_words_headings > 0 ) {
			$headings = $this->query( '//h1|//h2|//h3|//h4|//h5|//h6|//*[@role="heading"]' );
			if ( 0 === count( $headings ) ) {
				$root  = $this->root();
				$words = $root ? count( preg_split( '/\s+/u', trim( $this->collapse( $root->textContent ) ), -1, PREG_SPLIT_NO_EMPTY ) ) : 0;
				if ( $root && $words >= $this->min_words_headings ) {
					/* translators: %d: number of words. */
					$this->add( 'heading-missing', $root, sprintf( __( '%d words, no headings', 'neatve-access-audit' ), $words ), array(), false );
				}
			}
		}

		// Paragraphs that start like list items, two or more in a row.
		$run = array();
		foreach ( $this->query( '//p' ) as $p ) {
			$text    = $this->collapse( $p->textContent );
			$is_item = (bool) preg_match( '/^(?:[-*•·–—▪►✓✔]|\d{1,2}[.)])\s+\S/u', $text );
			// Several items in one paragraph separated by <br>.
			if ( ! $is_item && $this->xpath->query( './/br', $p )->length >= 1 ) {
				$lines = preg_split( '/<br\s*\/?>/i', (string) $this->dom->saveHTML( $p ) );
				$hits  = 0;
				foreach ( $lines as $line ) {
					if ( preg_match( '/^(?:[-*•·–—▪►✓✔]|\d{1,2}[.)])\s+\S/u', $this->collapse( wp_strip_all_tags( $line ) ) ) ) {
						++$hits;
					}
				}
				if ( $hits >= 2 ) {
					$this->add( 'list-fake', $p );
					$run = array();
					continue;
				}
			}
			if ( $is_item && ( empty( $run ) || $this->are_adjacent( end( $run ), $p ) ) ) {
				$run[] = $p;
			} elseif ( $is_item ) {
				$this->flush_list_run( $run );
				$run = array( $p );
			} else {
				$this->flush_list_run( $run );
				$run = array();
			}
		}
		$this->flush_list_run( $run );

		// Justified text.
		foreach ( $this->query( '//*[contains(@class,"has-text-align-justify")]|//*[contains(@style,"justify")]' ) as $el ) {
			if ( $this->is_hidden( $el ) ) {
				continue;
			}
			$styles = $this->parse_style( $el->getAttribute( 'style' ) );
			$class  = ' ' . $el->getAttribute( 'class' ) . ' ';
			if ( false !== strpos( $class, ' has-text-align-justify ' ) || ( isset( $styles['text-align'] ) && 'justify' === strtolower( $styles['text-align'] ) ) ) {
				$this->add( 'text-justified', $el );
			}
		}
	}

	/**
	 * Report a run of fake list paragraphs once.
	 *
	 * @param DOMElement[] $run Paragraphs.
	 */
	private function flush_list_run( array $run ) {
		if ( count( $run ) >= 2 ) {
			/* translators: %d: number of lines. */
			$this->add( 'list-fake', $run[0], sprintf( __( '%d lines in a row', 'neatve-access-audit' ), count( $run ) ) );
		}
	}

	/**
	 * Hidden focusable elements, positive tabindex, duplicate ids.
	 */
	private function check_aria() {
		$focusable = './/a[@href]|.//button|.//input[not(@type="hidden")]|.//select|.//textarea|.//*[@tabindex]';
		foreach ( $this->query( '//*[@aria-hidden="true"]' ) as $hidden ) {
			$items = $this->xpath->query( $focusable, $hidden );
			if ( ! $items ) {
				continue;
			}
			foreach ( $items as $item ) {
				if ( ! $item instanceof DOMElement || $item->hasAttribute( 'disabled' ) ) {
					continue;
				}
				$tabindex = trim( $item->getAttribute( 'tabindex' ) );
				if ( '' !== $tabindex && (int) $tabindex < 0 ) {
					continue;
				}
				if ( $item->hasAttribute( 'tabindex' ) && '' === $tabindex ) {
					continue;
				}
				$this->add( 'aria-hidden-focusable', $item );
			}
		}

		foreach ( $this->query( '//*[@tabindex]' ) as $el ) {
			$value = trim( $el->getAttribute( 'tabindex' ) );
			if ( is_numeric( $value ) && (int) $value > 0 ) {
				/* translators: %d: tabindex value. */
				$this->add( 'tabindex-positive', $el, sprintf( __( 'tabindex="%d"', 'neatve-access-audit' ), (int) $value ) );
			}
		}

		$seen = array();
		foreach ( $this->query( '//*[@id]' ) as $el ) {
			$id = $el->getAttribute( 'id' );
			if ( '' === $id || 'nvaa-root' === $id ) {
				continue;
			}
			if ( isset( $seen[ $id ] ) ) {
				if ( 1 === $seen[ $id ] ) {
					/* translators: %s: the repeated id. */
					$this->add( 'id-duplicate', $el, sprintf( __( 'id="%s"', 'neatve-access-audit' ), $this->truncate( $id, 40 ) ) );
				}
				++$seen[ $id ];
			} else {
				$seen[ $id ] = 1;
			}
		}
	}

	/* ------------------------------------------------------------------ */
	/* Accessible name helpers                                             */
	/* ------------------------------------------------------------------ */

	/**
	 * Simplified accessible name computation (aria-labelledby, aria-label,
	 * content, title), which covers what content editors actually produce.
	 *
	 * @param DOMElement $el Element.
	 * @return string
	 */
	private function accessible_name( DOMElement $el ) {
		$name = $this->attr_name( $el );
		if ( '' !== $name ) {
			return $name;
		}
		$name = $this->collapse( $this->text_of( $el ) );
		if ( '' !== $name ) {
			return $name;
		}
		return $this->collapse( $el->getAttribute( 'title' ) );
	}

	/**
	 * Name from aria-labelledby or aria-label only.
	 *
	 * @param DOMElement $el Element.
	 * @return string
	 */
	private function attr_name( DOMElement $el ) {
		$labelledby = trim( $el->getAttribute( 'aria-labelledby' ) );
		if ( '' !== $labelledby ) {
			$parts = array();
			foreach ( preg_split( '/\s+/', $labelledby ) as $id ) {
				$ref = $this->by_id( $id );
				if ( $ref ) {
					$parts[] = $this->text_of( $ref );
				}
			}
			$text = $this->collapse( implode( ' ', $parts ) );
			if ( '' !== $text ) {
				return $text;
			}
		}
		return $this->collapse( $el->getAttribute( 'aria-label' ) );
	}

	/**
	 * Text a screen reader would read inside an element.
	 *
	 * @param DOMNode $node Node.
	 * @return string
	 */
	private function text_of( DOMNode $node ) {
		if ( XML_TEXT_NODE === $node->nodeType ) {
			return $node->nodeValue;
		}
		if ( ! $node instanceof DOMElement ) {
			return '';
		}
		if ( 'true' === strtolower( $node->getAttribute( 'aria-hidden' ) ) || in_array( $node->nodeName, array( 'script', 'style', 'template' ), true ) ) {
			return '';
		}
		if ( 'img' === $node->nodeName || ( 'input' === $node->nodeName && 'image' === strtolower( $node->getAttribute( 'type' ) ) ) ) {
			$label = $this->attr_name( $node );
			return ' ' . ( '' !== $label ? $label : $node->getAttribute( 'alt' ) ) . ' ';
		}
		if ( 'svg' === $node->nodeName ) {
			$label = $this->attr_name( $node );
			if ( '' !== $label ) {
				return ' ' . $label . ' ';
			}
			foreach ( $node->childNodes as $child ) {
				if ( $child instanceof DOMElement && 'title' === $child->nodeName ) {
					return ' ' . $child->textContent . ' ';
				}
			}
			return '';
		}

		$label = $node->hasAttribute( 'aria-label' ) ? $this->attr_name( $node ) : '';
		if ( '' !== $label && 'nvaa-root' !== $node->getAttribute( 'id' ) ) {
			return ' ' . $label . ' ';
		}

		$out = '';
		foreach ( $node->childNodes as $child ) {
			$out .= $this->text_of( $child );
		}
		return $out;
	}

	/**
	 * Whether a form control is labelled.
	 *
	 * @param DOMElement $field Field.
	 * @return bool
	 */
	private function field_has_label( DOMElement $field ) {
		if ( '' !== $this->attr_name( $field ) || '' !== trim( $field->getAttribute( 'title' ) ) ) {
			return true;
		}
		$id = $field->getAttribute( 'id' );
		if ( '' !== $id ) {
			foreach ( $this->query( '//label' ) as $label ) {
				if ( $label->getAttribute( 'for' ) === $id && '' !== $this->collapse( $this->text_of( $label ) ) ) {
					return true;
				}
			}
		}
		for ( $p = $field->parentNode; $p instanceof DOMElement; $p = $p->parentNode ) {
			if ( 'label' === $p->nodeName ) {
				return '' !== $this->collapse( $this->text_of( $p ) );
			}
		}
		return false;
	}

	/**
	 * Whether a link's name or nearby screen-reader text warns of a new tab.
	 *
	 * @param DOMElement $a    Link.
	 * @param string     $name Its accessible name.
	 * @return bool
	 */
	private function mentions_new_window( DOMElement $a, $name ) {
		$haystack = $this->lower( $name . ' ' . $a->getAttribute( 'title' ) . ' ' . $a->textContent );
		foreach ( self::$new_window_hints as $hint ) {
			if ( false !== strpos( $haystack, $hint ) ) {
				return true;
			}
		}
		return false;
	}

	/* ------------------------------------------------------------------ */
	/* Colour helpers                                                      */
	/* ------------------------------------------------------------------ */

	/**
	 * Find the effective text or background colour for an element by
	 * walking up to the scan root.
	 *
	 * @param DOMElement $el   Element.
	 * @param string     $kind 'fg' or 'bg'.
	 * @return array{color:array|null,explicit:bool,unknown:bool}
	 */
	private function find_color( DOMElement $el, $kind ) {
		for ( $node = $el; $node instanceof DOMElement; $node = $node->parentNode ) {
			if ( 'nvaa-root' === $node->getAttribute( 'id' ) ) {
				break;
			}
			$styles  = $this->parse_style( $node->getAttribute( 'style' ) );
			$classes = preg_split( '/\s+/', $node->getAttribute( 'class' ) );

			if ( 'fg' === $kind ) {
				if ( isset( $styles['color'] ) ) {
					$c = $this->resolve_color( $styles['color'] );
					if ( $c ) {
						return array( 'color' => $c, 'explicit' => true, 'unknown' => false );
					}
				}
				foreach ( $classes as $class ) {
					if ( preg_match( '/^has-(.+)-color$/', $class, $m ) && 'text' !== $m[1] && 'background' !== substr( $m[1], -10 ) && 'link' !== $m[1] ) {
						if ( isset( $this->palette[ $m[1] ] ) ) {
							$c = $this->resolve_color( $this->palette[ $m[1] ] );
							if ( $c ) {
								return array( 'color' => $c, 'explicit' => true, 'unknown' => false );
							}
						}
					}
				}
			} else {
				foreach ( array( 'background-image', 'background' ) as $prop ) {
					if ( isset( $styles[ $prop ] ) && preg_match( '/gradient|url\(/i', $styles[ $prop ] ) ) {
						return array( 'color' => null, 'explicit' => true, 'unknown' => true );
					}
				}
				foreach ( array( 'background-color', 'background' ) as $prop ) {
					if ( isset( $styles[ $prop ] ) ) {
						$c = $this->resolve_color( $styles[ $prop ] );
						if ( $c && $c[3] > 0 ) {
							return array( 'color' => $c, 'explicit' => true, 'unknown' => false );
						}
					}
				}
				foreach ( $classes as $class ) {
					if ( preg_match( '/^has-(.+)-gradient-background$/', $class ) ) {
						return array( 'color' => null, 'explicit' => true, 'unknown' => true );
					}
					if ( preg_match( '/^has-(.+)-background-color$/', $class, $m ) && isset( $this->palette[ $m[1] ] ) ) {
						$c = $this->resolve_color( $this->palette[ $m[1] ] );
						if ( $c ) {
							return array( 'color' => $c, 'explicit' => true, 'unknown' => false );
						}
					}
				}
				// Image backgrounds (cover block) make contrast unknowable here.
				if ( in_array( 'wp-block-cover', $classes, true ) || in_array( 'wp-block-cover__inner-container', $classes, true ) ) {
					return array( 'color' => null, 'explicit' => true, 'unknown' => true );
				}
			}
		}

		return array(
			'color'    => 'fg' === $kind ? $this->default_fg : $this->default_bg,
			'explicit' => false,
			'unknown'  => false,
		);
	}

	/**
	 * Resolve a CSS colour, including var(--wp--preset--color--slug).
	 *
	 * @param string $value CSS value.
	 * @return array|null
	 */
	private function resolve_color( $value ) {
		$value = trim( (string) $value );
		if ( preg_match( '/var\(\s*--wp--preset--color--([a-z0-9-]+)/i', $value, $m ) ) {
			return isset( $this->palette[ $m[1] ] ) ? NVAA_Contrast::parse( $this->palette[ $m[1] ] ) : null;
		}
		if ( preg_match( '/^var\(/i', $value ) ) {
			return null;
		}
		// "background: #fff url(...)" style shorthands: take the first colour token.
		if ( preg_match( '/(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b[a-z]+\b)/i', $value, $m ) ) {
			$parsed = NVAA_Contrast::parse( $m[1] );
			if ( $parsed ) {
				return $parsed;
			}
		}
		return NVAA_Contrast::parse( $value );
	}

	/**
	 * Effective font size in px, if known.
	 *
	 * @param DOMElement $el Element.
	 * @return float|null
	 */
	private function font_size( DOMElement $el ) {
		$defaults = array(
			'h1' => 32,
			'h2' => 24,
			'h3' => 18.72,
			'h4' => 16,
			'h5' => 13.28,
			'h6' => 10.72,
		);
		for ( $node = $el; $node instanceof DOMElement; $node = $node->parentNode ) {
			$styles = $this->parse_style( $node->getAttribute( 'style' ) );
			if ( isset( $styles['font-size'] ) ) {
				$px = NVAA_Contrast::font_size_px( $styles['font-size'] );
				if ( null !== $px ) {
					return $px;
				}
			}
			if ( isset( $defaults[ $node->nodeName ] ) ) {
				return $defaults[ $node->nodeName ];
			}
			if ( 'nvaa-root' === $node->getAttribute( 'id' ) ) {
				break;
			}
		}
		return 16.0;
	}

	/**
	 * Whether text is bold.
	 *
	 * @param DOMElement $el Element.
	 * @return bool
	 */
	private function is_bold( DOMElement $el ) {
		for ( $node = $el; $node instanceof DOMElement; $node = $node->parentNode ) {
			if ( in_array( $node->nodeName, array( 'strong', 'b', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'th' ), true ) ) {
				return true;
			}
			$styles = $this->parse_style( $node->getAttribute( 'style' ) );
			if ( isset( $styles['font-weight'] ) ) {
				$w = strtolower( $styles['font-weight'] );
				return 'bold' === $w || 'bolder' === $w || ( is_numeric( $w ) && (int) $w >= 700 );
			}
			if ( 'nvaa-root' === $node->getAttribute( 'id' ) ) {
				break;
			}
		}
		return false;
	}

	/**
	 * Parse an inline style attribute.
	 *
	 * @param string $style Style attribute.
	 * @return array<string,string>
	 */
	private function parse_style( $style ) {
		$out = array();
		foreach ( explode( ';', (string) $style ) as $decl ) {
			$pos = strpos( $decl, ':' );
			if ( false === $pos ) {
				continue;
			}
			$prop = strtolower( trim( substr( $decl, 0, $pos ) ) );
			$val  = trim( substr( $decl, $pos + 1 ) );
			if ( '' !== $prop && '' !== $val ) {
				$out[ $prop ] = $val;
			}
		}
		return $out;
	}

	/**
	 * Whether an ancestor already produced a contrast issue for the same colours.
	 *
	 * @param DOMElement $el       Element.
	 * @param string     $pair     Colour pair key.
	 * @param array      $reported Reported [element, pair] tuples.
	 * @return bool
	 */
	private function ancestor_reported( DOMElement $el, $pair, array $reported ) {
		foreach ( $reported as $entry ) {
			if ( $entry[1] !== $pair ) {
				continue;
			}
			for ( $p = $el->parentNode; $p instanceof DOMElement; $p = $p->parentNode ) {
				if ( $p->isSameNode( $entry[0] ) ) {
					return true;
				}
			}
		}
		return false;
	}

	/* ------------------------------------------------------------------ */
	/* Generic helpers                                                     */
	/* ------------------------------------------------------------------ */

	/**
	 * Record an issue.
	 *
	 * @param string     $rule    Rule id.
	 * @param DOMElement $el      Offending element.
	 * @param string     $detail  Extra, specific description.
	 * @param array      $context Machine-readable extras.
	 * @param bool       $snippet Whether to include the element's HTML.
	 */
	private function add( $rule, DOMElement $el, $detail = '', array $context = array(), $snippet = true ) {
		if ( in_array( $rule, $this->disabled, true ) ) {
			return;
		}
		$def = NVAA_Rules::get( $rule );
		if ( ! $def ) {
			return;
		}
		$html = $snippet ? $this->snippet( $el ) : '';

		// Fingerprint used to ignore one specific issue. Counting repeats
		// keeps identical elements apart.
		$base = $rule . '|' . $html . '|' . $detail;
		$n    = 0;
		foreach ( $this->issues as $existing ) {
			if ( isset( $existing['base'] ) && $existing['base'] === $base ) {
				++$n;
			}
		}

		$this->issues[] = array(
			'rule'     => $rule,
			'severity' => $def['severity'],
			'wcag'     => $def['wcag'],
			'title'    => $def['title'],
			'help'     => $def['help'],
			'detail'   => $detail,
			'snippet'  => $html,
			'context'  => $context,
			'fp'       => substr( md5( $base . '|' . $n ), 0, 12 ),
			'base'     => $base,
		);
	}

	/**
	 * XPath query scoped to the scan root.
	 *
	 * @param string $expr Expression.
	 * @return DOMElement[]
	 */
	private function query( $expr ) {
		$scoped = implode(
			'|',
			array_map(
				static function ( $part ) {
					$part = trim( $part );
					return 0 === strpos( $part, '//*[@id="nvaa-root"]' ) ? $part : '//*[@id="nvaa-root"]' . $part;
				},
				explode( '|', $expr )
			)
		);
		$list   = $this->xpath->query( $scoped );
		$out    = array();
		if ( $list ) {
			foreach ( $list as $node ) {
				if ( $node instanceof DOMElement ) {
					$out[] = $node;
				}
			}
		}
		return $out;
	}

	/**
	 * Element by id within the scan root.
	 *
	 * @param string $id Id.
	 * @return DOMElement|null
	 */
	private function by_id( $id ) {
		$list = $this->xpath->query( '//*[@id="nvaa-root"]//*[@id=' . $this->xpath_literal( $id ) . ']' );
		return ( $list && $list->length ) ? $list->item( 0 ) : null;
	}

	/**
	 * Safely quote a string for XPath.
	 *
	 * @param string $s Value.
	 * @return string
	 */
	private function xpath_literal( $s ) {
		if ( false === strpos( $s, "'" ) ) {
			return "'" . $s . "'";
		}
		if ( false === strpos( $s, '"' ) ) {
			return '"' . $s . '"';
		}
		return "concat('" . str_replace( "'", "', \"'\", '", $s ) . "')";
	}

	/**
	 * Hidden from everyone, including assistive technology.
	 *
	 * @param DOMElement $el Element.
	 * @return bool
	 */
	private function is_hidden( DOMElement $el ) {
		for ( $node = $el; $node instanceof DOMElement; $node = $node->parentNode ) {
			if ( 'nvaa-root' === $node->getAttribute( 'id' ) ) {
				return false;
			}
			if ( $node->hasAttribute( 'hidden' ) || 'true' === strtolower( $node->getAttribute( 'aria-hidden' ) ) ) {
				return true;
			}
			if ( preg_match( '/display\s*:\s*none|visibility\s*:\s*hidden/i', $node->getAttribute( 'style' ) ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Whether the element has its own non-whitespace text.
	 *
	 * @param DOMElement $el Element.
	 * @return bool
	 */
	private function has_direct_text( DOMElement $el ) {
		foreach ( $el->childNodes as $child ) {
			if ( XML_TEXT_NODE === $child->nodeType && '' !== trim( str_replace( "\xc2\xa0", ' ', $child->nodeValue ) ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Attachment id and src of an image, used by the "fix in media" button.
	 *
	 * @param DOMElement $img Image.
	 * @return array
	 */
	private function image_context( DOMElement $img ) {
		$ctx = array( 'src' => $img->getAttribute( 'src' ) );
		if ( preg_match( '/\bwp-image-(\d+)\b/', $img->getAttribute( 'class' ), $m ) ) {
			$ctx['attachment_id'] = (int) $m[1];
		}
		return $ctx;
	}

	/**
	 * Placeholder or file-name alt text.
	 *
	 * @param string $alt Alt text.
	 * @param string $src Image src.
	 * @return bool
	 */
	private function looks_like_placeholder_alt( $alt, $src ) {
		$norm = $this->normalize( $alt );
		if ( $this->in_list( $norm, self::$placeholder_alts ) ) {
			return true;
		}
		if ( preg_match( '/\.(jpe?g|png|gif|webp|svg|avif|bmp|tiff?|heic)$/i', $alt ) ) {
			return true;
		}
		if ( preg_match( '/^(img|image|dsc|dscn|dcim|pxl|screenshot|screen shot|ekran görüntüsü|photo|whatsapp image|wp)[\s_-]*[\d_-]{3,}/iu', $alt ) ) {
			return true;
		}
		if ( preg_match( '/^[\w-]*\d{4,}[\w-]*$/u', $alt ) && false === strpos( $alt, ' ' ) ) {
			return true;
		}
		if ( '' !== $src ) {
			$base = $this->lower( pathinfo( wp_parse_url( $src, PHP_URL_PATH ) ?: '', PATHINFO_FILENAME ) );
			$base = preg_replace( '/-\d+x\d+$/', '', $base );
			if ( '' !== $base && $this->lower( str_replace( ' ', '-', $alt ) ) === $base && preg_match( '/[\d_-]/', $base ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * A short "where does this link go" hint.
	 *
	 * @param DOMElement $a Link.
	 * @return string
	 */
	private function href_hint( DOMElement $a ) {
		$href = $a->getAttribute( 'href' );
		/* translators: %s: link URL. */
		return '' === $href ? '' : sprintf( __( 'Goes to %s', 'neatve-access-audit' ), $this->truncate( $href, 70 ) );
	}

	/**
	 * Host of a URL for display.
	 *
	 * @param string $url URL.
	 * @return string
	 */
	private function host_of( $url ) {
		$host = wp_parse_url( $url, PHP_URL_HOST );
		/* translators: %s: host name of an embed. */
		return $host ? sprintf( __( 'Embed from %s', 'neatve-access-audit' ), $host ) : '';
	}

	/**
	 * The wrapper element around the scanned HTML.
	 *
	 * @return DOMElement|null
	 */
	private function root() {
		$list = $this->xpath->query( '//*[@id="nvaa-root"]' );
		return ( $list && $list->length ) ? $list->item( 0 ) : null;
	}

	/**
	 * Remove elements matching the exclude selectors.
	 */
	private function remove_excluded() {
		foreach ( $this->exclude as $sel ) {
			if ( '.' === $sel[0] ) {
				$expr = '//*[contains(concat(" ", normalize-space(@class), " "), ' . $this->xpath_literal( ' ' . substr( $sel, 1 ) . ' ' ) . ')]';
			} elseif ( '#' === $sel[0] ) {
				$expr = '//*[@id=' . $this->xpath_literal( substr( $sel, 1 ) ) . ']';
			} else {
				$expr = '//' . strtolower( $sel );
			}
			foreach ( $this->query( $expr ) as $el ) {
				if ( $el->parentNode ) {
					$el->parentNode->removeChild( $el );
				}
			}
		}
	}

	/**
	 * Whether two elements follow each other with only whitespace between
	 * them, either as siblings or inside sibling wrappers (figure + p).
	 *
	 * @param DOMElement $a First element.
	 * @param DOMElement $b Second element.
	 * @return bool
	 */
	private function are_adjacent( DOMElement $a, DOMElement $b ) {
		$next = $this->next_element( $a );
		if ( $next && $next->isSameNode( $b ) ) {
			return true;
		}
		// Climb from $a while it is the last element of its parent.
		$node = $a;
		for ( $i = 0; $i < 3 && $node->parentNode instanceof DOMElement; $i++ ) {
			if ( $this->next_element( $node ) ) {
				break;
			}
			$node = $node->parentNode;
		}
		$after = $this->next_element( $node );
		if ( ! $after ) {
			return false;
		}
		// Descend into $after while $b could be its first element.
		for ( $i = 0; $i < 4 && $after instanceof DOMElement; $i++ ) {
			if ( $after->isSameNode( $b ) ) {
				return true;
			}
			$after = $this->first_element( $after );
		}
		return false;
	}

	/**
	 * Next element sibling, skipping whitespace text.
	 *
	 * @param DOMNode $node Node.
	 * @return DOMElement|null
	 */
	private function next_element( DOMNode $node ) {
		for ( $n = $node->nextSibling; $n; $n = $n->nextSibling ) {
			if ( $n instanceof DOMElement ) {
				return $n;
			}
			if ( XML_TEXT_NODE === $n->nodeType && '' !== trim( str_replace( "\xc2\xa0", ' ', $n->nodeValue ) ) ) {
				return null;
			}
		}
		return null;
	}

	/**
	 * First child element, if no text comes before it.
	 *
	 * @param DOMElement $el Element.
	 * @return DOMElement|null
	 */
	private function first_element( DOMElement $el ) {
		foreach ( $el->childNodes as $n ) {
			if ( $n instanceof DOMElement ) {
				return $n;
			}
			if ( XML_TEXT_NODE === $n->nodeType && '' !== trim( $n->nodeValue ) ) {
				return null;
			}
		}
		return null;
	}

	/**
	 * Caption text of the figure an image sits in.
	 *
	 * @param DOMElement $img Image.
	 * @return string
	 */
	private function caption_of( DOMElement $img ) {
		for ( $p = $img->parentNode, $i = 0; $p instanceof DOMElement && $i < 3; $p = $p->parentNode, $i++ ) {
			if ( 'figure' === $p->nodeName ) {
				$cap = $this->xpath->query( './figcaption', $p );
				return ( $cap && $cap->length ) ? $this->collapse( $cap->item( 0 )->textContent ) : '';
			}
		}
		return '';
	}

	/**
	 * Document extension of a link target, or ''.
	 *
	 * @param string $href Link URL.
	 * @return string
	 */
	private function file_extension( $href ) {
		$path = (string) wp_parse_url( $href, PHP_URL_PATH );
		if ( preg_match( '/\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|zip|csv|epub)$/i', $path, $m ) ) {
			return strtolower( $m[1] );
		}
		return '';
	}

	/**
	 * Outer HTML, whitespace collapsed and truncated.
	 *
	 * @param DOMElement $el Element.
	 * @return string
	 */
	private function snippet( DOMElement $el ) {
		$html = $this->dom->saveHTML( $el );
		$html = preg_replace( '/\s+/', ' ', (string) $html );
		return $this->truncate( trim( $html ), 220 );
	}

	/**
	 * Collapse whitespace.
	 *
	 * @param string $s Text.
	 * @return string
	 */
	private function collapse( $s ) {
		return trim( preg_replace( '/[\s\x{00A0}]+/u', ' ', (string) $s ) );
	}

	/**
	 * Lowercase, trimmed, without surrounding punctuation or arrows.
	 *
	 * @param string $s Text.
	 * @return string
	 */
	private function normalize( $s ) {
		$s = $this->lower( $this->collapse( $s ) );
		$s = preg_replace( '/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/u', '', $s );
		return (string) $s;
	}

	/**
	 * Multibyte-safe lowercase, including Turkish dotted capital I.
	 *
	 * @param string $s Text.
	 * @return string
	 */
	private function lower( $s ) {
		$s = str_replace( 'İ', 'i', (string) $s );
		return function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
	}

	/**
	 * Whether normalized text is in a word list. Dotted and dotless i are
	 * treated as the same letter, so "TIKLAYIN" matches "tıklayın".
	 *
	 * @param string   $normalized Normalized text.
	 * @param string[] $list       Word list.
	 * @return bool
	 */
	private function in_list( $normalized, array $list ) {
		$key = str_replace( 'ı', 'i', $normalized );
		foreach ( $list as $item ) {
			if ( str_replace( 'ı', 'i', $item ) === $key ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Multibyte-safe length.
	 *
	 * @param string $s Text.
	 * @return int
	 */
	private function strlen( $s ) {
		return function_exists( 'mb_strlen' ) ? mb_strlen( $s, 'UTF-8' ) : strlen( $s );
	}

	/**
	 * Truncate with an ellipsis.
	 *
	 * @param string $s   Text.
	 * @param int    $max Max length.
	 * @return string
	 */
	private function truncate( $s, $max ) {
		$s = (string) $s;
		if ( $this->strlen( $s ) <= $max ) {
			return $s;
		}
		return ( function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max - 1, 'UTF-8' ) : substr( $s, 0, $max - 1 ) ) . '…';
	}
}
