<?php
/**
 * Rule definitions shown to users.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registry of every check, its severity and the WCAG criterion it maps to.
 */
class NVAA_Rules {

	const ERROR   = 'error';
	const WARNING = 'warning';
	const NOTICE  = 'notice';

	/**
	 * Default score weight per severity.
	 *
	 * @var array<string,int>
	 */
	public static $weights = array(
		self::ERROR   => 10,
		self::WARNING => 3,
		self::NOTICE  => 1,
	);

	/**
	 * Request-level cache of the rule list.
	 *
	 * @var array|null
	 */
	private static $cache = null;

	/**
	 * WCAG criteria used by the rules: number => [slug for the W3C
	 * "Understanding" page, conformance level].
	 *
	 * @var array<string,array{0:string,1:string}>
	 */
	public static $criteria = array(
		'1.1.1' => array( 'non-text-content', 'A' ),
		'1.2.2' => array( 'captions-prerecorded', 'A' ),
		'1.3.1' => array( 'info-and-relationships', 'A' ),
		'1.4.2' => array( 'audio-control', 'A' ),
		'1.4.3' => array( 'contrast-minimum', 'AA' ),
		'1.4.6' => array( 'contrast-enhanced', 'AAA' ),
		'1.4.8' => array( 'visual-presentation', 'AAA' ),
		'2.4.3' => array( 'focus-order', 'A' ),
		'2.4.4' => array( 'link-purpose-in-context', 'A' ),
		'2.4.6' => array( 'headings-and-labels', 'AA' ),
		'3.2.5' => array( 'change-on-request', 'AAA' ),
		'3.3.2' => array( 'labels-or-instructions', 'A' ),
		'4.1.2' => array( 'name-role-value', 'A' ),
	);

	/**
	 * Rule categories, used to group rules in the UI.
	 *
	 * @return array<string,string>
	 */
	public static function categories() {
		return array(
			'images'    => __( 'Images', 'neatve-access-audit' ),
			'links'     => __( 'Links', 'neatve-access-audit' ),
			'structure' => __( 'Structure', 'neatve-access-audit' ),
			'color'     => __( 'Colour', 'neatve-access-audit' ),
			'forms'     => __( 'Forms & controls', 'neatve-access-audit' ),
			'media'     => __( 'Media & embeds', 'neatve-access-audit' ),
			'aria'      => __( 'ARIA & keyboard', 'neatve-access-audit' ),
		);
	}

	/**
	 * The four WCAG principles, keyed by their leading digit.
	 *
	 * @return array<string,string>
	 */
	public static function principles() {
		return array(
			'1' => __( 'Perceivable', 'neatve-access-audit' ),
			'2' => __( 'Operable', 'neatve-access-audit' ),
			'3' => __( 'Understandable', 'neatve-access-audit' ),
			'4' => __( 'Robust', 'neatve-access-audit' ),
		);
	}

	/**
	 * Built-in rules before overrides.
	 *
	 * @return array
	 */
	private static function base() {
		return array(
			'img-alt-missing'       => array(
				'severity' => self::ERROR,
				'wcag'     => '1.1.1',
				'category' => 'images',
				'title'    => __( 'Image has no alt attribute', 'neatve-access-audit' ),
				'help'     => __( 'Describe what the image shows or why it is there. If it is purely decorative, set an empty alt (alt="").', 'neatve-access-audit' ),
			),
			'img-alt-filename'      => array(
				'severity' => self::WARNING,
				'wcag'     => '1.1.1',
				'category' => 'images',
				'title'    => __( 'Alt text looks like a file name or a placeholder', 'neatve-access-audit' ),
				'help'     => __( 'Screen readers will read this aloud. Replace it with a short description of the image.', 'neatve-access-audit' ),
			),
			'img-alt-long'          => array(
				'severity' => self::NOTICE,
				'wcag'     => '1.1.1',
				'category' => 'images',
				'title'    => __( 'Alt text is very long', 'neatve-access-audit' ),
				'help'     => __( 'Keep alt text under about 150 characters. Put longer descriptions in a caption or the surrounding text.', 'neatve-access-audit' ),
			),
			'img-alt-redundant'     => array(
				'severity' => self::NOTICE,
				'wcag'     => '1.1.1',
				'category' => 'images',
				'title'    => __( 'Alt text repeats the caption', 'neatve-access-audit' ),
				'help'     => __( 'Screen readers will read the same text twice. Make the alt text describe the image and let the caption add context, or the other way round.', 'neatve-access-audit' ),
			),
			'link-empty'            => array(
				'severity' => self::ERROR,
				'wcag'     => '2.4.4',
				'category' => 'links',
				'title'    => __( 'Link has no accessible name', 'neatve-access-audit' ),
				'help'     => __( 'Add visible link text, alt text on the linked image, or an aria-label that says where the link goes.', 'neatve-access-audit' ),
			),
			'link-vague'            => array(
				'severity' => self::WARNING,
				'wcag'     => '2.4.4',
				'category' => 'links',
				'title'    => __( 'Link text does not describe the destination', 'neatve-access-audit' ),
				'help'     => __( 'Phrases like "click here" or "read more" make no sense out of context. Describe where the link goes instead.', 'neatve-access-audit' ),
			),
			'link-url-text'         => array(
				'severity' => self::NOTICE,
				'wcag'     => '2.4.4',
				'category' => 'links',
				'title'    => __( 'Link text is a raw web address', 'neatve-access-audit' ),
				'help'     => __( 'Screen readers spell out long addresses character by character. Use the name of the page or site as link text.', 'neatve-access-audit' ),
			),
			'link-new-window'       => array(
				'severity' => self::NOTICE,
				'wcag'     => '3.2.5',
				'category' => 'links',
				'title'    => __( 'Link opens a new window without warning', 'neatve-access-audit' ),
				'help'     => __( 'Tell people the link opens in a new tab, for example by adding "(opens in a new tab)" to the link text or aria-label.', 'neatve-access-audit' ),
			),
			'link-file'             => array(
				'severity' => self::NOTICE,
				'wcag'     => '2.4.4',
				'category' => 'links',
				'title'    => __( 'Link to a document does not say its format', 'neatve-access-audit' ),
				'help'     => __( 'Let people know before they click that a link downloads a file, for example "Price list (PDF, 2 MB)".', 'neatve-access-audit' ),
			),
			'link-redundant'        => array(
				'severity' => self::NOTICE,
				'wcag'     => '2.4.4',
				'category' => 'links',
				'title'    => __( 'Two links next to each other go to the same place', 'neatve-access-audit' ),
				'help'     => __( 'An image link and a text link to the same page make keyboard and screen reader users go through it twice. Combine them into one link.', 'neatve-access-audit' ),
			),
			'heading-empty'         => array(
				'severity' => self::ERROR,
				'wcag'     => '1.3.1',
				'category' => 'structure',
				'title'    => __( 'Heading is empty', 'neatve-access-audit' ),
				'help'     => __( 'Empty headings are announced by screen readers but say nothing. Add text or remove the heading.', 'neatve-access-audit' ),
			),
			'heading-skip'          => array(
				'severity' => self::WARNING,
				'wcag'     => '1.3.1',
				'category' => 'structure',
				'title'    => __( 'Heading level skipped', 'neatve-access-audit' ),
				'help'     => __( 'Headings should go down one level at a time (H2 then H3), so the page outline makes sense. Change the level, then restyle it if needed.', 'neatve-access-audit' ),
			),
			'heading-h1'            => array(
				'severity' => self::NOTICE,
				'wcag'     => '1.3.1',
				'category' => 'structure',
				'title'    => __( 'H1 used inside content', 'neatve-access-audit' ),
				'help'     => __( 'Most themes already output the post title as the H1. Use H2 for the top level of your content.', 'neatve-access-audit' ),
			),
			'heading-missing'       => array(
				'severity' => self::NOTICE,
				'wcag'     => '2.4.6',
				'category' => 'structure',
				'title'    => __( 'Long content without headings', 'neatve-access-audit' ),
				'help'     => __( 'Screen reader users jump between headings to find their way. Break long texts into sections with H2 headings.', 'neatve-access-audit' ),
			),
			'list-fake'             => array(
				'severity' => self::WARNING,
				'wcag'     => '1.3.1',
				'category' => 'structure',
				'title'    => __( 'Text looks like a list but is not marked up as one', 'neatve-access-audit' ),
				'help'     => __( 'Lines that start with "-", "•" or "1." are only a list visually. Use the List block so screen readers announce the items.', 'neatve-access-audit' ),
			),
			'table-headers'         => array(
				'severity' => self::WARNING,
				'wcag'     => '1.3.1',
				'category' => 'structure',
				'title'    => __( 'Table has no header cells', 'neatve-access-audit' ),
				'help'     => __( 'Turn on the header row (or first column) so screen readers can tell which column each value belongs to.', 'neatve-access-audit' ),
			),
			'text-justified'        => array(
				'severity' => self::NOTICE,
				'wcag'     => '1.4.8',
				'category' => 'structure',
				'title'    => __( 'Justified text', 'neatve-access-audit' ),
				'help'     => __( 'Justified text creates uneven gaps between words, which makes reading harder for people with dyslexia. Align text to the left (or right for RTL languages).', 'neatve-access-audit' ),
			),
			'contrast-low'          => array(
				'severity' => self::ERROR,
				'wcag'     => '1.4.3',
				'category' => 'color',
				'title'    => __( 'Text contrast is too low', 'neatve-access-audit' ),
				'help'     => __( 'Normal text needs a contrast ratio of at least 4.5:1 and large text at least 3:1. Darken the text or lighten the background.', 'neatve-access-audit' ),
			),
			'contrast-enhanced'     => array(
				'severity' => self::NOTICE,
				'wcag'     => '1.4.6',
				'category' => 'color',
				'title'    => __( 'Text contrast is below the AAA level', 'neatve-access-audit' ),
				'help'     => __( 'For AAA, normal text needs 7:1 and large text 4.5:1. This is only checked when your target is WCAG AAA.', 'neatve-access-audit' ),
			),
			'button-empty'          => array(
				'severity' => self::ERROR,
				'wcag'     => '4.1.2',
				'category' => 'forms',
				'title'    => __( 'Button has no accessible name', 'neatve-access-audit' ),
				'help'     => __( 'Add text inside the button, or an aria-label if it only shows an icon.', 'neatve-access-audit' ),
			),
			'form-label'            => array(
				'severity' => self::ERROR,
				'wcag'     => '3.3.2',
				'category' => 'forms',
				'title'    => __( 'Form field has no label', 'neatve-access-audit' ),
				'help'     => __( 'Connect a <label for="..."> to the field, wrap the field in a label, or add aria-label. Placeholder text is not a label.', 'neatve-access-audit' ),
			),
			'iframe-title'          => array(
				'severity' => self::ERROR,
				'wcag'     => '4.1.2',
				'category' => 'media',
				'title'    => __( 'Embedded frame has no title', 'neatve-access-audit' ),
				'help'     => __( 'Add a title attribute that says what the embed is, for example title="Map of our office".', 'neatve-access-audit' ),
			),
			'media-autoplay'        => array(
				'severity' => self::WARNING,
				'wcag'     => '1.4.2',
				'category' => 'media',
				'title'    => __( 'Audio may play automatically', 'neatve-access-audit' ),
				'help'     => __( 'Sound that starts on its own interferes with screen readers. Remove autoplay, or mute the video.', 'neatve-access-audit' ),
			),
			'video-captions'        => array(
				'severity' => self::WARNING,
				'wcag'     => '1.2.2',
				'category' => 'media',
				'title'    => __( 'Video has no captions track', 'neatve-access-audit' ),
				'help'     => __( 'Add a captions or subtitles track (a .vtt file) so deaf and hard-of-hearing visitors can follow it. Ignore this if the video has no speech.', 'neatve-access-audit' ),
			),
			'aria-hidden-focusable' => array(
				'severity' => self::ERROR,
				'wcag'     => '4.1.2',
				'category' => 'aria',
				'title'    => __( 'Hidden element can still receive keyboard focus', 'neatve-access-audit' ),
				'help'     => __( 'Content inside aria-hidden="true" is invisible to screen readers, but links and buttons in it can still be tabbed to, which leaves users on a silent element. Remove aria-hidden or add tabindex="-1".', 'neatve-access-audit' ),
			),
			'tabindex-positive'     => array(
				'severity' => self::WARNING,
				'wcag'     => '2.4.3',
				'category' => 'aria',
				'title'    => __( 'Positive tabindex changes the focus order', 'neatve-access-audit' ),
				'help'     => __( 'A tabindex above 0 moves the element ahead of everything else on the page when tabbing. Use tabindex="0" or remove it.', 'neatve-access-audit' ),
			),
			'id-duplicate'          => array(
				'severity' => self::WARNING,
				'wcag'     => '1.3.1',
				'category' => 'aria',
				'title'    => __( 'The same id is used more than once', 'neatve-access-audit' ),
				'help'     => __( 'Labels, aria-labelledby and skip links point to elements by id. When an id is repeated, they may point to the wrong one. Make each id unique.', 'neatve-access-audit' ),
			),
		);
	}

	/**
	 * All rules, keyed by id, with user severity overrides applied.
	 *
	 * @return array<string,array{severity:string,wcag:string,level:string,principle:string,category:string,title:string,help:string,default_severity:string}>
	 */
	public static function all() {
		if ( null !== self::$cache ) {
			return self::$cache;
		}

		$overrides = class_exists( 'NVAA_Settings' ) ? (array) NVAA_Settings::get()['severity_overrides'] : array();
		$rules     = array();

		foreach ( self::base() as $id => $rule ) {
			$rule['default_severity'] = $rule['severity'];
			if ( isset( $overrides[ $id ] ) && in_array( $overrides[ $id ], self::severities(), true ) ) {
				$rule['severity'] = $overrides[ $id ];
			}
			$rule['level']     = isset( self::$criteria[ $rule['wcag'] ] ) ? self::$criteria[ $rule['wcag'] ][1] : 'A';
			$rule['principle'] = substr( $rule['wcag'], 0, 1 );
			$rules[ $id ]      = $rule;
		}

		/**
		 * Filter the rule registry, for example to change a severity or a text.
		 *
		 * @param array $rules Rules keyed by id.
		 */
		self::$cache = apply_filters( 'nvaa_rules', $rules );
		return self::$cache;
	}

	/**
	 * Forget the cached rule list (after settings change).
	 */
	public static function flush() {
		self::$cache = null;
	}

	/**
	 * Valid severities.
	 *
	 * @return string[]
	 */
	public static function severities() {
		return array( self::ERROR, self::WARNING, self::NOTICE );
	}

	/**
	 * One rule, or null.
	 *
	 * @param string $id Rule id.
	 * @return array|null
	 */
	public static function get( $id ) {
		$all = self::all();
		return isset( $all[ $id ] ) ? $all[ $id ] : null;
	}

	/**
	 * Link to the W3C "Understanding" page for a criterion.
	 *
	 * @param string $wcag Criterion number.
	 * @return string
	 */
	public static function understanding_url( $wcag ) {
		if ( ! isset( self::$criteria[ $wcag ] ) ) {
			return 'https://www.w3.org/WAI/WCAG22/Understanding/';
		}
		return 'https://www.w3.org/WAI/WCAG22/Understanding/' . self::$criteria[ $wcag ][0] . '.html';
	}

	/**
	 * Current score weights (settings can change them).
	 *
	 * @return array<string,int>
	 */
	public static function weights() {
		$weights = self::$weights;
		if ( class_exists( 'NVAA_Settings' ) ) {
			$saved = (array) NVAA_Settings::get()['weights'];
			foreach ( self::severities() as $sev ) {
				if ( isset( $saved[ $sev ] ) ) {
					$weights[ $sev ] = max( 0, min( 50, (int) $saved[ $sev ] ) );
				}
			}
		}
		return $weights;
	}

	/**
	 * Score from 0 to 100 for a list of issues.
	 *
	 * @param array $issues Issues with a 'severity' key.
	 * @return int
	 */
	public static function score( array $issues ) {
		$counts = array(
			self::ERROR   => 0,
			self::WARNING => 0,
			self::NOTICE  => 0,
		);
		foreach ( $issues as $issue ) {
			$sev = isset( $issue['severity'] ) && isset( $counts[ $issue['severity'] ] ) ? $issue['severity'] : self::NOTICE;
			++$counts[ $sev ];
		}
		return self::score_from_counts( $counts );
	}

	/**
	 * Score from severity counts.
	 *
	 * @param array $counts Counts keyed by severity.
	 * @return int
	 */
	public static function score_from_counts( array $counts ) {
		$penalty = 0;
		foreach ( self::weights() as $sev => $weight ) {
			$penalty += $weight * ( isset( $counts[ $sev ] ) ? (int) $counts[ $sev ] : 0 );
		}
		return max( 0, 100 - $penalty );
	}

	/**
	 * Rule list for JavaScript.
	 *
	 * @return array
	 */
	public static function for_client() {
		$out = array();
		foreach ( self::all() as $id => $rule ) {
			$out[ $id ] = array(
				'severity'        => $rule['severity'],
				'defaultSeverity' => isset( $rule['default_severity'] ) ? $rule['default_severity'] : $rule['severity'],
				'wcag'            => $rule['wcag'],
				'level'           => isset( $rule['level'] ) ? $rule['level'] : 'A',
				'principle'       => isset( $rule['principle'] ) ? $rule['principle'] : substr( $rule['wcag'], 0, 1 ),
				'category'        => isset( $rule['category'] ) ? $rule['category'] : 'structure',
				'title'           => $rule['title'],
				'help'            => $rule['help'],
				'url'             => self::understanding_url( $rule['wcag'] ),
			);
		}
		return $out;
	}
}
