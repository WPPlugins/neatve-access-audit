<?php
/**
 * Admin screen, editor panel, post list column, dashboard widget and
 * admin bar indicator.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Admin-side wiring.
 */
class NVAA_Admin {

	const SLUG = 'neatve-access-audit';

	/**
	 * Hook suffix of the admin page.
	 *
	 * @var string
	 */
	private static $hook = '';

	/**
	 * Capability needed to see the report.
	 *
	 * @return string
	 */
	public static function view_capability() {
		/**
		 * Filter who can see the accessibility report. Defaults to editors.
		 *
		 * @param string $capability Capability.
		 */
		return (string) apply_filters( 'nvaa_view_capability', 'edit_others_posts' );
	}

	/**
	 * Register hooks.
	 */
	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'enqueue_block_editor_assets', array( __CLASS__, 'editor_assets' ) );
		add_action( 'admin_init', array( __CLASS__, 'columns' ) );
		add_action( 'wp_dashboard_setup', array( __CLASS__, 'dashboard_widget' ) );
		add_action( 'admin_bar_menu', array( __CLASS__, 'admin_bar' ), 90 );
		add_filter( 'plugin_action_links_' . plugin_basename( NVAA_FILE ), array( __CLASS__, 'action_links' ) );
		add_filter( 'admin_footer_text', array( __CLASS__, 'footer_text' ) );
	}

	/**
	 * URL of a section of the report.
	 *
	 * @param string $tab  Tab name.
	 * @param string $hash Optional hash.
	 * @return string
	 */
	public static function url( $tab = '', $hash = '' ) {
		$url = admin_url( 'admin.php?page=' . self::SLUG );
		if ( '' !== $tab ) {
			$url .= '#/' . $tab . ( '' !== $hash ? '/' . $hash : '' );
		}
		return $url;
	}

	/**
	 * Add the menu page.
	 */
	public static function menu() {
		self::$hook = (string) add_menu_page(
			__( 'Access Audit', 'neatve-access-audit' ),
			__( 'Access Audit', 'neatve-access-audit' ),
			self::view_capability(),
			self::SLUG,
			array( __CLASS__, 'render_page' ),
			'dashicons-universal-access-alt',
			81
		);
	}

	/**
	 * Links on the Plugins screen.
	 *
	 * @param array $links Links.
	 * @return array
	 */
	public static function action_links( $links ) {
		$extra = array( '<a href="' . esc_url( self::url() ) . '">' . esc_html__( 'Open report', 'neatve-access-audit' ) . '</a>' );
		if ( current_user_can( 'manage_options' ) ) {
			$extra[] = '<a href="' . esc_url( self::url( 'settings' ) ) . '">' . esc_html__( 'Settings', 'neatve-access-audit' ) . '</a>';
		}
		return array_merge( $extra, $links );
	}

	/**
	 * Footer note on the plugin screen only.
	 *
	 * @param string $text Footer text.
	 * @return string
	 */
	public static function footer_text( $text ) {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || $screen->id !== self::$hook ) {
			return $text;
		}
		return esc_html__( 'Automated checks find many problems, not all. Test with a keyboard and a screen reader too.', 'neatve-access-audit' );
	}

	/**
	 * Page container; the app renders into it.
	 */
	public static function render_page() {
		echo '<div class="wrap nvaa-wrap"><h1 class="screen-reader-text">' . esc_html__( 'Access Audit', 'neatve-access-audit' ) . '</h1><div id="nvaa-app"><p class="nvaa-loading">' . esc_html__( 'Loading…', 'neatve-access-audit' ) . '</p></div>'
			. '<noscript><div class="notice notice-error"><p>' . esc_html__( 'Access Audit needs JavaScript.', 'neatve-access-audit' ) . '</p></div></noscript></div>';
	}

	/**
	 * Admin page assets.
	 *
	 * @param string $hook Current hook suffix.
	 */
	public static function assets( $hook ) {
		if ( $hook !== self::$hook ) {
			return;
		}

		wp_enqueue_style( 'wp-components' );
		wp_enqueue_style( 'nvaa-admin', NVAA_URL . 'assets/css/admin.css', array( 'wp-components' ), NVAA_VERSION );

		wp_enqueue_script( 'nvaa-engine', NVAA_URL . 'assets/js/engine.js', array( 'wp-i18n' ), NVAA_VERSION, true );
		wp_set_script_translations( 'nvaa-engine', 'neatve-access-audit', NVAA_DIR . 'languages' );
		wp_enqueue_script( 'nvaa-seo', NVAA_URL . 'assets/js/seo.js', array( 'wp-i18n' ), NVAA_VERSION, true );
		wp_set_script_translations( 'nvaa-seo', 'neatve-access-audit', NVAA_DIR . 'languages' );
		if ( current_user_can( 'upload_files' ) ) {
			wp_enqueue_media();
		}
		wp_enqueue_script(
			'nvaa-admin',
			NVAA_URL . 'assets/js/admin.js',
			array( 'wp-element', 'wp-components', 'wp-api-fetch', 'wp-i18n', 'wp-url', 'wp-date', 'nvaa-engine', 'nvaa-seo' ),
			NVAA_VERSION,
			true
		);
		wp_set_script_translations( 'nvaa-admin', 'neatve-access-audit', NVAA_DIR . 'languages' );

		$palette = array();
		foreach ( NVAA_Store::palette() as $slug => $color ) {
			$palette[] = array(
				'slug'  => $slug,
				'color' => $color,
			);
		}

		wp_localize_script(
			'nvaa-admin',
			'nvaaAdmin',
			array(
				'canManage'      => current_user_can( 'manage_options' ),
				'canUpload'      => current_user_can( 'upload_files' ),
				'canPages'       => NVAA_REST::can_manage_statement(),
				'version'        => NVAA_VERSION,
				'mediaEditBase'  => admin_url( 'post.php?action=edit&post=' ),
				'palette'        => array_slice( $palette, 0, 40 ),
				'siteName'       => wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ),
				'homeUrl'        => home_url( '/' ),
				'templates'      => self::template_urls(),
				'commandPalette' => (bool) NVAA_Settings::get()['command_palette'],
				'inspector'      => (bool) NVAA_Settings::get()['inspector'],
				'fixesOn'        => NVAA_Frontend::active_fixes(),
				'adminBase'      => admin_url(),
				'seo'            => NVAA_SEO::admin_context(),
			)
		);
	}

	/**
	 * Sample pages for the template scan: one of each kind the theme renders
	 * differently.
	 *
	 * @return array<int,array{key:string,label:string,url:string}>
	 */
	public static function template_urls() {
		$out = array(
			array(
				'key'   => 'home',
				'label' => __( 'Home page', 'neatve-access-audit' ),
				'url'   => home_url( '/' ),
			),
		);

		$post = get_posts(
			array(
				'post_type'      => 'post',
				'post_status'    => 'publish',
				'posts_per_page' => 1,
				'fields'         => 'ids',
			)
		);
		if ( $post ) {
			$out[] = array(
				'key'   => 'post',
				'label' => __( 'Latest post', 'neatve-access-audit' ),
				'url'   => get_permalink( $post[0] ),
			);
		}

		$front = (int) get_option( 'page_on_front' );
		$page  = get_posts(
			array(
				'post_type'      => 'page',
				'post_status'    => 'publish',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'post__not_in'   => $front ? array( $front ) : array(), // phpcs:ignore WordPressVIPMinimum.Performance.WPQueryParams.PostNotIn_post__not_in
			)
		);
		if ( $page ) {
			$out[] = array(
				'key'   => 'page',
				'label' => __( 'A page', 'neatve-access-audit' ),
				'url'   => get_permalink( $page[0] ),
			);
		}

		$blog = (int) get_option( 'page_for_posts' );
		if ( $blog ) {
			$out[] = array(
				'key'   => 'blog',
				'label' => __( 'Blog index', 'neatve-access-audit' ),
				'url'   => get_permalink( $blog ),
			);
		}

		$cats = get_categories(
			array(
				'number'     => 1,
				'hide_empty' => true,
			)
		);
		if ( $cats ) {
			$out[] = array(
				'key'   => 'archive',
				'label' => __( 'Category archive', 'neatve-access-audit' ),
				'url'   => get_category_link( $cats[0] ),
			);
		}

		$out[] = array(
			'key'   => 'search',
			'label' => __( 'Search results', 'neatve-access-audit' ),
			'url'   => add_query_arg( 's', 'a', home_url( '/' ) ),
		);
		$out[] = array(
			'key'   => '404',
			'label' => __( 'Not found (404)', 'neatve-access-audit' ),
			'url'   => home_url( '/nvaa-page-that-does-not-exist-' . wp_rand( 1000, 9999 ) . '/' ),
		);

		/**
		 * Filter the pages the template scan visits.
		 *
		 * @param array $out List of key, label, url.
		 */
		return array_values( (array) apply_filters( 'nvaa_template_urls', $out ) );
	}

	/**
	 * Block editor sidebar.
	 */
	public static function editor_assets() {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( $screen && ( 'site-editor' === $screen->base || 'widgets' === $screen->base || 'customize' === $screen->base ) ) {
			return;
		}
		if ( $screen && ! empty( $screen->post_type ) && ! in_array( $screen->post_type, NVAA_Settings::post_types(), true ) ) {
			return;
		}

		wp_enqueue_style( 'nvaa-editor', NVAA_URL . 'assets/css/editor.css', array(), NVAA_VERSION );
		wp_enqueue_script(
			'nvaa-editor',
			NVAA_URL . 'assets/js/editor.js',
			array( 'wp-element', 'wp-components', 'wp-api-fetch', 'wp-i18n', 'wp-plugins', 'wp-data', 'wp-editor', 'wp-block-editor', 'wp-blocks', 'wp-compose', 'wp-core-data' ),
			NVAA_VERSION,
			true
		);
		wp_set_script_translations( 'nvaa-editor', 'neatve-access-audit', NVAA_DIR . 'languages' );
		wp_localize_script(
			'nvaa-editor',
			'nvaaEditor',
			array(
				'gate'      => NVAA_Settings::get()['publish_gate'],
				'reportUrl' => self::url(),
				'seo'       => array(
					'active'   => NVAA_SEO::active(),
					'conflict' => NVAA_SEO::conflict(),
					'siteName' => wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ),
					'siteIcon' => has_site_icon() ? get_site_icon_url( 64 ) : '',
					'sep'      => NVAA_Settings::get()['seo_title_sep'],
					'homeUrl'  => home_url( '/' ),
				),
			)
		);
	}

	/**
	 * Score column on post list screens.
	 */
	public static function columns() {
		if ( ! NVAA_Settings::get()['list_column'] || ! current_user_can( 'edit_posts' ) ) {
			return;
		}
		foreach ( NVAA_Settings::post_types() as $type ) {
			add_filter( "manage_{$type}_posts_columns", array( __CLASS__, 'add_column' ) );
			add_action( "manage_{$type}_posts_custom_column", array( __CLASS__, 'column_value' ), 10, 2 );
			add_filter( "manage_edit-{$type}_sortable_columns", array( __CLASS__, 'sortable_column' ) );
		}
		add_action( 'pre_get_posts', array( __CLASS__, 'sort_by_score' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'column_styles' ) );
	}

	/**
	 * Add the column.
	 *
	 * @param array $cols Columns.
	 * @return array
	 */
	public static function add_column( $cols ) {
		$cols['nvaa_score'] = '<span title="' . esc_attr__( 'Accessibility score', 'neatve-access-audit' ) . '">' . esc_html__( 'Access', 'neatve-access-audit' ) . '</span>';
		return $cols;
	}

	/**
	 * Make the column sortable.
	 *
	 * @param array $cols Sortable columns.
	 * @return array
	 */
	public static function sortable_column( $cols ) {
		$cols['nvaa_score'] = 'nvaa_score';
		return $cols;
	}

	/**
	 * Sort the list by score.
	 *
	 * @param WP_Query $query Query.
	 */
	public static function sort_by_score( $query ) {
		if ( ! is_admin() || ! $query->is_main_query() || 'nvaa_score' !== $query->get( 'orderby' ) ) {
			return;
		}
		$query->set(
			'meta_query', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
			array(
				'relation'   => 'OR',
				'nvaa_score' => array(
					'key'  => NVAA_Store::META_SCORE,
					'type' => 'NUMERIC',
				),
				array(
					'key'     => NVAA_Store::META_SCORE,
					'compare' => 'NOT EXISTS',
				),
			)
		);
		$query->set( 'orderby', 'nvaa_score' );
	}

	/**
	 * Badge styles for the list column.
	 *
	 * @param string $hook Current admin page.
	 */
	public static function column_styles( $hook ) {
		if ( 'edit.php' !== $hook ) {
			return;
		}
		wp_register_style( 'nvaa-list', false, array(), NVAA_VERSION );
		wp_enqueue_style( 'nvaa-list' );
		wp_add_inline_style( 'nvaa-list', '.column-nvaa_score{width:6em}.nvaa-badge{display:inline-block;min-width:2.4em;padding:1px 6px;border-radius:10px;font-weight:600;text-align:center;font-size:12px;line-height:18px;text-decoration:none}.nvaa-badge.good{background:#e6f4ea;color:#14532d}.nvaa-badge.fair{background:#fff4e0;color:#713f12}.nvaa-badge.poor{background:#fde8e8;color:#7f1d1d}' );
	}

	/**
	 * Print the score badge.
	 *
	 * @param string $column  Column id.
	 * @param int    $post_id Post id.
	 */
	public static function column_value( $column, $post_id ) {
		if ( 'nvaa_score' !== $column ) {
			return;
		}
		$result = NVAA_Store::can_read( $post_id ) ? NVAA_Store::get( $post_id ) : null;
		if ( ! $result ) {
			echo '<span aria-hidden="true">—</span><span class="screen-reader-text">' . esc_html__( 'Not checked yet', 'neatve-access-audit' ) . '</span>';
			return;
		}
		$score  = (int) $result['score'];
		$errors = (int) $result['counts']['error'];
		/* translators: 1: score out of 100, 2: number of errors. */
		$label = sprintf( _n( 'Score %1$d of 100, %2$d error', 'Score %1$d of 100, %2$d errors', $errors, 'neatve-access-audit' ), $score, $errors );
		printf(
			'<a href="%1$s" class="nvaa-badge %2$s" aria-label="%3$s" title="%3$s">%4$d</a>',
			esc_url( self::url( 'issues', (string) (int) $post_id ) ),
			esc_attr( self::grade( $score ) ),
			esc_attr( $label ),
			(int) $score
		);
	}

	/**
	 * Score grade name.
	 *
	 * @param int|null $score Score.
	 * @return string
	 */
	public static function grade( $score ) {
		if ( null === $score ) {
			return 'none';
		}
		return $score >= 90 ? 'good' : ( $score >= 60 ? 'fair' : 'poor' );
	}

	/**
	 * Register the dashboard widget.
	 */
	public static function dashboard_widget() {
		if ( ! NVAA_Settings::get()['dashboard_widget'] || ! current_user_can( self::view_capability() ) ) {
			return;
		}
		wp_add_dashboard_widget( 'nvaa_dashboard', __( 'Accessibility', 'neatve-access-audit' ), array( __CLASS__, 'render_widget' ) );
	}

	/**
	 * Dashboard widget content (plain PHP, no extra scripts).
	 */
	public static function render_widget() {
		// The cached summary covers every post, so it is only used for users
		// who may read all of them; others get a summary of their own.
		$reads_all = NVAA_Store::user_reads_all();
		$s         = $reads_all ? get_transient( 'nvaa_widget_summary' ) : null;
		if ( ! is_array( $s ) ) {
			$s = NVAA_Store::summary( true );
			if ( $reads_all ) {
				set_transient( 'nvaa_widget_summary', $s, 10 * MINUTE_IN_SECONDS );
			}
		}
		if ( null === $s['score'] ) {
			echo '<p>' . esc_html__( 'Your content has not been checked yet.', 'neatve-access-audit' ) . '</p>';
			echo '<p><a class="button button-primary" href="' . esc_url( self::url() ) . '">' . esc_html__( 'Scan my site', 'neatve-access-audit' ) . '</a></p>';
			return;
		}

		$grade   = self::grade( $s['score'] );
		$history = $reads_all ? NVAA_History::all() : array();
		$prev    = count( $history ) > 1 ? $history[ count( $history ) - 2 ] : null;
		$colors  = array(
			'good' => '#00782a',
			'fair' => '#a35400',
			'poor' => '#c02b2c',
		);

		echo '<div style="display:flex;gap:16px;align-items:center">';
		/* translators: %d: score. */
		echo '<div role="img" aria-label="' . esc_attr( sprintf( __( 'Accessibility score: %d out of 100', 'neatve-access-audit' ), $s['score'] ) ) . '" style="flex:none;width:64px;height:64px;border-radius:50%;border:6px solid ' . esc_attr( $colors[ $grade ] ) . ';display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700">' . (int) $s['score'] . '</div>';
		echo '<div>';
		/* translators: 1: errors, 2: warnings, 3: notices. */
		echo '<p style="margin:0 0 4px">' . esc_html( sprintf( __( '%1$d errors · %2$d warnings · %3$d notices', 'neatve-access-audit' ), $s['counts']['error'], $s['counts']['warning'], $s['counts']['notice'] ) ) . '</p>';
		/* translators: 1: clean pages, 2: scanned pages. */
		echo '<p style="margin:0;color:#50575e">' . esc_html( sprintf( __( '%1$d of %2$d pages have no problems.', 'neatve-access-audit' ), $s['clean'], $s['scanned'] ) ) . '</p>';
		if ( $prev && null !== $prev['score'] ) {
			$diff = (int) $s['score'] - (int) $prev['score'];
			if ( 0 !== $diff ) {
				/* translators: %s: signed number of points, e.g. +4. */
				echo '<p style="margin:4px 0 0;color:' . ( $diff > 0 ? '#00782a' : '#c02b2c' ) . '">' . esc_html( sprintf( __( '%s since the previous scan', 'neatve-access-audit' ), ( $diff > 0 ? '+' : '' ) . $diff ) ) . '</p>';
			}
		}
		echo '</div></div>';

		if ( $s['worst'] ) {
			echo '<h3 style="margin:16px 0 8px;font-weight:600">' . esc_html__( 'Needs attention', 'neatve-access-audit' ) . '</h3><ul style="margin:0">';
			foreach ( array_slice( $s['worst'], 0, 3 ) as $w ) {
				echo '<li style="display:flex;justify-content:space-between;gap:8px"><a href="' . esc_url( self::url( 'issues', (string) $w['id'] ) ) . '">' . esc_html( $w['title'] ) . '</a><span>' . (int) $w['score'] . '</span></li>';
			}
			echo '</ul>';
		}
		echo '<p style="margin-bottom:0"><a href="' . esc_url( self::url() ) . '">' . esc_html__( 'Open the full report →', 'neatve-access-audit' ) . '</a></p>';
	}

	/**
	 * Score of the current post in the admin bar on the front end.
	 *
	 * @param WP_Admin_Bar $bar Admin bar.
	 */
	public static function admin_bar( $bar ) {
		if ( is_admin() || ! is_singular() || ! NVAA_Settings::get()['admin_bar'] ) {
			return;
		}
		$post = get_queried_object();
		if ( ! $post instanceof WP_Post || ! current_user_can( 'edit_post', $post->ID ) || ! in_array( $post->post_type, NVAA_Settings::post_types(), true ) ) {
			return;
		}
		$result = NVAA_Store::get( $post->ID );
		$colors = array(
			'good' => '#68de7c',
			'fair' => '#f0c33c',
			'poor' => '#ff8085',
			'none' => '#c3c4c7',
		);
		$score  = $result ? (int) $result['score'] : null;
		$grade  = self::grade( $score );
		$dot    = '<span aria-hidden="true" style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:' . esc_attr( $colors[ $grade ] ) . '"></span>';
		/* translators: %d: score. */
		$label = null === $score ? __( 'A11y: not checked', 'neatve-access-audit' ) : sprintf( __( 'A11y %d', 'neatve-access-audit' ), $score );

		$bar->add_node(
			array(
				'id'    => 'nvaa-score',
				'title' => $dot . esc_html( $label ),
				'href'  => self::url( 'issues', (string) $post->ID ),
				'meta'  => array( 'title' => __( 'Accessibility score of this page', 'neatve-access-audit' ) ),
			)
		);
		if ( $result ) {
			$lines = array(
				/* translators: %d: number of errors. */
				'error'   => __( 'Errors: %d', 'neatve-access-audit' ),
				/* translators: %d: number of warnings. */
				'warning' => __( 'Warnings: %d', 'neatve-access-audit' ),
				/* translators: %d: number of notices. */
				'notice'  => __( 'Notices: %d', 'neatve-access-audit' ),
			);
			foreach ( $lines as $sev => $text ) {
				$bar->add_node(
					array(
						'parent' => 'nvaa-score',
						'id'     => 'nvaa-score-' . $sev,
						'title'  => esc_html( sprintf( $text, (int) $result['counts'][ $sev ] ) ),
						'href'   => self::url( 'issues', (string) $post->ID ),
					)
				);
			}
		}
	}
}
