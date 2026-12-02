<?php
/**
 * Front end: the on-page inspector for editors and the opt-in fixes for
 * every visitor.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Front-end wiring.
 */
class NVAA_Frontend {

	/**
	 * Register hooks.
	 */
	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'inspector_assets' ) );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'fix_assets' ) );
		add_action( 'admin_bar_menu', array( __CLASS__, 'admin_bar' ), 91 );
	}

	/**
	 * Fix switches and their labels, in display order.
	 *
	 * @return array<string,array{title:string,help:string}>
	 */
	public static function fixes() {
		return array(
			'fix_skip_link'      => array(
				'title' => __( 'Add a "Skip to content" link', 'neatve-access-audit' ),
				'help'  => __( 'Only when the theme has none. It appears when a keyboard user presses Tab and jumps to the main content.', 'neatve-access-audit' ),
			),
			'fix_focus'          => array(
				'title' => __( 'Always show a focus ring', 'neatve-access-audit' ),
				'help'  => __( 'A clear outline around the element that has keyboard focus, even if the theme removed it.', 'neatve-access-audit' ),
			),
			'fix_new_tab'        => array(
				'title' => __( 'Announce links that open a new tab', 'neatve-access-audit' ),
				'help'  => __( 'Adds "(opens in a new tab)" for screen readers to links with target="_blank".', 'neatve-access-audit' ),
			),
			'fix_zoom'           => array(
				'title' => __( 'Allow zoom on phones', 'neatve-access-audit' ),
				'help'  => __( 'Removes user-scalable=no and maximum-scale from the viewport tag.', 'neatve-access-audit' ),
			),
			'fix_reduced_motion' => array(
				'title' => __( 'Respect "reduce motion"', 'neatve-access-audit' ),
				'help'  => __( 'Stops animations and smooth scrolling for visitors who asked their device for less motion.', 'neatve-access-audit' ),
			),
			'fix_underline'      => array(
				'title' => __( 'Underline links in content', 'neatve-access-audit' ),
				'help'  => __( 'Links inside posts are recognisable without relying on colour. Buttons are left alone.', 'neatve-access-audit' ),
			),
		);
	}

	/**
	 * Who can open the inspector.
	 *
	 * @return bool
	 */
	public static function can_inspect() {
		/**
		 * Filter the capability needed for the on-page inspector.
		 *
		 * @param string $capability Capability. Defaults to edit_posts.
		 */
		$cap = (string) apply_filters( 'nvaa_inspector_capability', 'edit_posts' );
		return NVAA_Settings::get()['inspector'] && is_user_logged_in() && current_user_can( $cap );
	}

	/**
	 * Inspector scripts, only for people who can use it.
	 */
	public static function inspector_assets() {
		if ( ! self::can_inspect() || ! is_admin_bar_showing() ) {
			return;
		}
		wp_enqueue_script( 'nvaa-engine', NVAA_URL . 'assets/js/engine.js', array( 'wp-i18n' ), NVAA_VERSION, true );
		wp_set_script_translations( 'nvaa-engine', 'neatve-access-audit', NVAA_DIR . 'languages' );
		wp_enqueue_script( 'nvaa-seo', NVAA_URL . 'assets/js/seo.js', array( 'wp-i18n' ), NVAA_VERSION, true );
		wp_set_script_translations( 'nvaa-seo', 'neatve-access-audit', NVAA_DIR . 'languages' );
		wp_enqueue_script( 'nvaa-inspector', NVAA_URL . 'assets/js/inspector.js', array( 'nvaa-engine', 'nvaa-seo', 'wp-i18n' ), NVAA_VERSION, true );
		wp_set_script_translations( 'nvaa-inspector', 'neatve-access-audit', NVAA_DIR . 'languages' );

		$report = NVAA_Admin::url();
		if ( is_singular() ) {
			$post = get_queried_object();
			if ( $post instanceof WP_Post && current_user_can( NVAA_Admin::view_capability() ) ) {
				$report = NVAA_Admin::url( 'issues', (string) $post->ID );
			}
		}

		wp_localize_script(
			'nvaa-inspector',
			'nvaaInspectorConfig',
			array(
				'reportUrl' => current_user_can( NVAA_Admin::view_capability() ) ? $report : '',
				'weights'   => NVAA_Rules::weights(),
				'disabled'  => NVAA_Settings::disabled_rules(),
				'seoUrl'    => current_user_can( NVAA_Admin::view_capability() ) ? NVAA_Admin::url( 'seo' ) : '',
				'vague'     => array_values( array_filter( array_map( 'trim', explode( "\n", (string) NVAA_Settings::get()['extra_vague_links'] ) ) ) ),
			)
		);
	}

	/**
	 * Toolbar button that opens the inspector.
	 *
	 * @param WP_Admin_Bar $bar Admin bar.
	 */
	public static function admin_bar( $bar ) {
		if ( is_admin() || ! self::can_inspect() ) {
			return;
		}
		$bar->add_node(
			array(
				'id'    => 'nvaa-inspect',
				'title' => '<span class="ab-icon dashicons dashicons-universal-access-alt" aria-hidden="true" style="top:2px"></span><span class="ab-label">' . esc_html__( 'Check this page', 'neatve-access-audit' ) . '</span>',
				'href'  => add_query_arg( 'nvaa-inspect', '1' ),
				'meta'  => array( 'title' => __( 'Check this page for accessibility problems (Alt+Shift+A)', 'neatve-access-audit' ) ),
			)
		);
	}

	/**
	 * Active fixes.
	 *
	 * @return string[] Fix keys that are on.
	 */
	public static function active_fixes() {
		$s   = NVAA_Settings::get();
		$out = array();
		foreach ( array_keys( self::fixes() ) as $key ) {
			if ( ! empty( $s[ $key ] ) ) {
				$out[] = $key;
			}
		}
		/**
		 * Filter which front-end fixes run on this request.
		 *
		 * @param string[] $out Fix keys.
		 */
		return (array) apply_filters( 'nvaa_active_fixes', $out );
	}

	/**
	 * Fix styles and the small script, only when a fix is on.
	 */
	public static function fix_assets() {
		$fixes = self::active_fixes();
		if ( ! $fixes ) {
			return;
		}

		$css = '';
		if ( in_array( 'fix_skip_link', $fixes, true ) ) {
			$css .= '.nvaa-skip-link{position:absolute;left:12px;top:-100px;z-index:100000;padding:12px 18px;background:#1e1e1e;color:#fff!important;font-weight:600;text-decoration:underline;border-radius:0 0 6px 6px;transition:top .15s}.nvaa-skip-link:focus{top:0;outline:3px solid #ffbf47;outline-offset:0}.admin-bar .nvaa-skip-link:focus{top:32px}@media screen and (max-width:782px){.admin-bar .nvaa-skip-link:focus{top:46px}}';
		}
		if ( in_array( 'fix_focus', $fixes, true ) ) {
			$css .= 'html.nvaa-fix-focus :focus-visible{outline:3px solid #2145e6!important;outline-offset:2px!important;box-shadow:0 0 0 5px rgba(255,255,255,.9)!important}';
		}
		if ( in_array( 'fix_new_tab', $fixes, true ) ) {
			$css .= '.nvaa-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}';
		}
		if ( in_array( 'fix_reduced_motion', $fixes, true ) ) {
			$css .= '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}';
		}
		if ( in_array( 'fix_underline', $fixes, true ) ) {
			$sel  = array( '.entry-content', '.wp-block-post-content', '.post-content', '.page-content', 'article .content' );
			$not  = ':not(.wp-block-button__link):not(.wp-element-button):not(.button):not(.btn)';
			$list = array();
			foreach ( $sel as $s ) {
				$list[] = $s . ' a' . $not;
			}
			$css .= implode( ',', $list ) . '{text-decoration:underline!important;text-underline-offset:.15em}';
		}

		wp_register_style( 'nvaa-fixes', false, array(), NVAA_VERSION );
		wp_enqueue_style( 'nvaa-fixes' );
		wp_add_inline_style( 'nvaa-fixes', $css );

		$js_fixes = array_values( array_intersect( $fixes, array( 'fix_skip_link', 'fix_focus', 'fix_new_tab', 'fix_zoom' ) ) );
		if ( $js_fixes ) {
			wp_enqueue_script( 'nvaa-fixes', NVAA_URL . 'assets/js/fixes.js', array(), NVAA_VERSION, array( 'strategy' => 'defer' ) );
			wp_localize_script(
				'nvaa-fixes',
				'nvaaFixes',
				array(
					'fixes'  => $js_fixes,
					'skip'   => __( 'Skip to content', 'neatve-access-audit' ),
					'newTab' => __( '(opens in a new tab)', 'neatve-access-audit' ),
				)
			);
		}
	}
}
