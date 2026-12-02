<?php
/**
 * Plugin settings.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Reads and writes the single settings option.
 */
class NVAA_Settings {

	const OPTION = 'nvaa_settings';

	/**
	 * Request-level cache.
	 *
	 * @var array|null
	 */
	private static $cache = null;

	/**
	 * Request-level cache of disabled rule ids.
	 *
	 * @var string[]|null
	 */
	private static $disabled_cache = null;

	/**
	 * Default settings.
	 *
	 * @return array
	 */
	public static function defaults() {
		$types = array( 'post', 'page' );
		if ( post_type_exists( 'product' ) ) {
			$types[] = 'product';
		}
		return array(
			// What to check.
			'post_types'         => $types,
			'statuses'           => array( 'publish', 'future', 'draft', 'pending', 'private' ),
			'target_level'       => 'AA',
			'disabled_rules'     => array(),
			'severity_overrides' => array(),
			'weights'            => NVAA_Rules::$weights,
			'extra_vague_links'  => '',
			'exclude_selectors'  => '',
			'min_words_headings' => 300,

			// Behaviour.
			'scan_on_save'       => true,
			'publish_gate'       => 'warn',
			'list_column'        => true,
			'dashboard_widget'   => true,
			'admin_bar'          => true,
			'inspector'          => true,
			'command_palette'    => true,

			// Front-end fixes, all off until switched on.
			'fix_skip_link'      => false,
			'fix_focus'          => false,
			'fix_new_tab'        => false,
			'fix_zoom'           => false,
			'fix_reduced_motion' => false,
			'fix_underline'      => false,

			// Scheduling and reports.
			'schedule'           => 'off',
			'email_report'       => false,
			'email_to'           => '',
			'email_only_changes' => true,
			'history_size'       => 60,
		) + NVAA_SEO::defaults();
	}

	/**
	 * All settings merged with defaults.
	 *
	 * @return array
	 */
	public static function get() {
		if ( null === self::$cache ) {
			$saved       = get_option( self::OPTION, array() );
			self::$cache = wp_parse_args( is_array( $saved ) ? $saved : array(), self::defaults() );
		}
		return self::$cache;
	}

	/**
	 * Validate and save settings. Unknown keys are ignored.
	 *
	 * @param array $input Raw input.
	 * @return array Saved settings.
	 */
	public static function update( array $input ) {
		$current = self::get();
		$rules   = array_keys( NVAA_Rules::all() );

		if ( isset( $input['post_types'] ) && is_array( $input['post_types'] ) ) {
			$valid                 = array_keys( self::available_post_types() );
			$current['post_types'] = array_values( array_intersect( array_map( 'sanitize_key', $input['post_types'] ), $valid ) );
		}
		if ( isset( $input['statuses'] ) && is_array( $input['statuses'] ) ) {
			$valid               = array_keys( self::available_statuses() );
			$current['statuses'] = array_values( array_intersect( array_map( 'sanitize_key', $input['statuses'] ), $valid ) );
			if ( empty( $current['statuses'] ) ) {
				$current['statuses'] = array( 'publish' );
			}
		}
		if ( isset( $input['target_level'] ) && in_array( $input['target_level'], array( 'A', 'AA', 'AAA' ), true ) ) {
			$current['target_level'] = $input['target_level'];
		}
		if ( isset( $input['disabled_rules'] ) && is_array( $input['disabled_rules'] ) ) {
			$current['disabled_rules'] = array_values( array_intersect( array_map( 'sanitize_key', $input['disabled_rules'] ), $rules ) );
		}
		if ( isset( $input['severity_overrides'] ) && is_array( $input['severity_overrides'] ) ) {
			$clean = array();
			foreach ( $input['severity_overrides'] as $rule => $sev ) {
				$rule = sanitize_key( $rule );
				if ( in_array( $rule, $rules, true ) && in_array( $sev, NVAA_Rules::severities(), true ) ) {
					$clean[ $rule ] = $sev;
				}
			}
			$current['severity_overrides'] = $clean;
		}
		if ( isset( $input['weights'] ) && is_array( $input['weights'] ) ) {
			foreach ( NVAA_Rules::severities() as $sev ) {
				if ( isset( $input['weights'][ $sev ] ) ) {
					$current['weights'][ $sev ] = max( 0, min( 50, absint( $input['weights'][ $sev ] ) ) );
				}
			}
		}
		if ( isset( $input['extra_vague_links'] ) ) {
			$current['extra_vague_links'] = sanitize_textarea_field( (string) $input['extra_vague_links'] );
		}
		if ( isset( $input['exclude_selectors'] ) ) {
			$current['exclude_selectors'] = sanitize_textarea_field( (string) $input['exclude_selectors'] );
		}
		if ( isset( $input['min_words_headings'] ) ) {
			$current['min_words_headings'] = max( 0, min( 5000, absint( $input['min_words_headings'] ) ) );
		}

		foreach ( array( 'scan_on_save', 'list_column', 'dashboard_widget', 'admin_bar', 'inspector', 'command_palette', 'email_report', 'email_only_changes', 'fix_skip_link', 'fix_focus', 'fix_new_tab', 'fix_zoom', 'fix_reduced_motion', 'fix_underline' ) as $flag ) {
			if ( isset( $input[ $flag ] ) ) {
				$current[ $flag ] = (bool) $input[ $flag ];
			}
		}
		if ( isset( $input['publish_gate'] ) && in_array( $input['publish_gate'], array( 'off', 'warn', 'block' ), true ) ) {
			$current['publish_gate'] = $input['publish_gate'];
		}
		if ( isset( $input['schedule'] ) && in_array( $input['schedule'], array( 'off', 'daily', 'weekly' ), true ) ) {
			$current['schedule'] = $input['schedule'];
		}
		if ( isset( $input['email_to'] ) ) {
			$emails              = array_filter( array_map( 'sanitize_email', array_map( 'trim', explode( ',', (string) $input['email_to'] ) ) ), 'is_email' );
			$current['email_to'] = implode( ', ', $emails );
		}
		if ( isset( $input['history_size'] ) ) {
			$current['history_size'] = max( 5, min( 365, absint( $input['history_size'] ) ) );
		}
		NVAA_SEO::sanitize( $input, $current );

		update_option( self::OPTION, $current, false );
		self::$cache          = null;
		self::$disabled_cache = null;
		NVAA_Rules::flush();

		/**
		 * Fires after settings are saved.
		 *
		 * @param array $current Saved settings.
		 */
		do_action( 'nvaa_settings_saved', $current );

		return self::get();
	}

	/**
	 * Restore defaults.
	 *
	 * @return array
	 */
	public static function reset() {
		delete_option( self::OPTION );
		self::$cache          = null;
		self::$disabled_cache = null;
		NVAA_Rules::flush();
		do_action( 'nvaa_settings_saved', self::get() );
		return self::get();
	}

	/**
	 * Public post types that use the editor.
	 *
	 * @return array<string,string> Slug => label.
	 */
	public static function available_post_types() {
		$out = array();
		foreach ( get_post_types( array( 'public' => true ), 'objects' ) as $type ) {
			if ( 'attachment' === $type->name || ! post_type_supports( $type->name, 'editor' ) ) {
				continue;
			}
			$out[ $type->name ] = $type->labels->name;
		}
		return $out;
	}

	/**
	 * Post statuses that can be scanned.
	 *
	 * @return array<string,string>
	 */
	public static function available_statuses() {
		return array(
			'publish' => __( 'Published', 'neatve-access-audit' ),
			'future'  => __( 'Scheduled', 'neatve-access-audit' ),
			'draft'   => __( 'Draft', 'neatve-access-audit' ),
			'pending' => __( 'Pending review', 'neatve-access-audit' ),
			'private' => __( 'Private', 'neatve-access-audit' ),
		);
	}

	/**
	 * Selected post types that still exist.
	 *
	 * @return string[]
	 */
	public static function post_types() {
		$types = array_intersect( (array) self::get()['post_types'], array_keys( self::available_post_types() ) );
		return array_values( $types );
	}

	/**
	 * Selected post statuses.
	 *
	 * @return string[]
	 */
	public static function statuses() {
		$statuses = array_values( array_intersect( (array) self::get()['statuses'], array_keys( self::available_statuses() ) ) );
		return $statuses ? $statuses : array( 'publish' );
	}

	/**
	 * Rule ids that are switched off, including AAA-only rules when the
	 * target is not AAA.
	 *
	 * @return string[]
	 */
	public static function disabled_rules() {
		if ( null !== self::$disabled_cache ) {
			return self::$disabled_cache;
		}
		$s        = self::get();
		$disabled = (array) $s['disabled_rules'];
		$levels   = array(
			'A'   => 1,
			'AA'  => 2,
			'AAA' => 3,
		);
		$target   = isset( $levels[ $s['target_level'] ] ) ? $levels[ $s['target_level'] ] : 2;

		foreach ( NVAA_Rules::all() as $id => $rule ) {
			$level = isset( $rule['level'], $levels[ $rule['level'] ] ) ? $levels[ $rule['level'] ] : 1;
			// AAA advice that is cheap to follow stays on at AA, the
			// enhanced contrast check only makes sense when aiming for AAA.
			if ( 'contrast-enhanced' === $id && $target < 3 ) {
				$disabled[] = $id;
			} elseif ( $level > $target && $level < 3 ) {
				$disabled[] = $id;
			}
		}
		self::$disabled_cache = array_values( array_unique( $disabled ) );
		return self::$disabled_cache;
	}

	/**
	 * Settings safe to export (no email addresses).
	 *
	 * @return array
	 */
	public static function export() {
		$s = self::get();
		unset( $s['email_to'] );
		return array(
			'plugin'   => 'neatve-access-audit',
			'version'  => NVAA_VERSION,
			'settings' => $s,
		);
	}
}
