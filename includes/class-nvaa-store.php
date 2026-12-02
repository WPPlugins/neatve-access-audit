<?php
/**
 * Scanning posts and storing results.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Stores scan results in post meta and builds site-wide summaries.
 */
class NVAA_Store {

	const META_ISSUES  = '_nvaa_issues';
	const META_COUNTS  = '_nvaa_counts';
	const META_SCORE   = '_nvaa_score';
	const META_SCANNED = '_nvaa_scanned';
	const META_IGNORED = '_nvaa_ignored';
	const OPTION_LAST  = 'nvaa_last_full_scan';

	/**
	 * Post statuses that are scanned.
	 *
	 * @return string[]
	 */
	public static function statuses() {
		return NVAA_Settings::statuses();
	}

	/**
	 * Build a scanner configured for the active theme and the settings.
	 *
	 * @return NVAA_Scanner
	 */
	public static function scanner() {
		$palette = self::palette();

		$fg = '';
		$bg = '';
		if ( function_exists( 'wp_get_global_styles' ) ) {
			$styles = wp_get_global_styles( array( 'color' ) );
			$fg     = isset( $styles['text'] ) && is_string( $styles['text'] ) ? $styles['text'] : '';
			$bg     = isset( $styles['background'] ) && is_string( $styles['background'] ) ? $styles['background'] : '';
		}
		if ( '' === $bg ) {
			$custom_bg = get_theme_mod( 'background_color' );
			$bg        = $custom_bg ? '#' . ltrim( $custom_bg, '#' ) : '#ffffff';
		}
		if ( '' === $fg ) {
			$fg = '#1e1e1e';
		}

		$settings = NVAA_Settings::get();
		$options  = array(
			'palette'            => $palette,
			'default_fg'         => $fg,
			'default_bg'         => $bg,
			'disabled'           => NVAA_Settings::disabled_rules(),
			'extra_vague'        => preg_split( '/[\r\n,]+/', (string) $settings['extra_vague_links'], -1, PREG_SPLIT_NO_EMPTY ),
			'exclude'            => preg_split( '/[\s,]+/', (string) $settings['exclude_selectors'], -1, PREG_SPLIT_NO_EMPTY ), // phpcs:ignore WordPressVIPMinimum.Performance.WPQueryParams.PostNotIn_exclude -- CSS selectors, not a query.
			'min_words_headings' => (int) $settings['min_words_headings'],
		);

		/**
		 * Filter scanner options (palette, default colours, disabled rules…).
		 *
		 * @param array $options Scanner options.
		 */
		return new NVAA_Scanner( apply_filters( 'nvaa_scanner_options', $options ) );
	}

	/**
	 * Theme colour palette, slug => colour.
	 *
	 * @return array<string,string>
	 */
	public static function palette() {
		$palette = array();
		if ( function_exists( 'wp_get_global_settings' ) ) {
			$sets = wp_get_global_settings( array( 'color', 'palette' ) );
			foreach ( array( 'default', 'theme', 'custom' ) as $origin ) {
				if ( empty( $sets[ $origin ] ) || ! is_array( $sets[ $origin ] ) ) {
					continue;
				}
				foreach ( $sets[ $origin ] as $entry ) {
					if ( isset( $entry['slug'], $entry['color'] ) ) {
						$palette[ $entry['slug'] ] = $entry['color'];
					}
				}
			}
		}
		return $palette;
	}

	/**
	 * Render post content the way visitors see it (blocks and shortcodes).
	 *
	 * @param WP_Post     $post    Post.
	 * @param string|null $content Unsaved content to use instead.
	 * @return string
	 */
	public static function render( WP_Post $post, $content = null ) {
		global $wp_query;

		$raw = null === $content ? $post->post_content : $content;

		$previous_post   = isset( $GLOBALS['post'] ) ? $GLOBALS['post'] : null;
		$GLOBALS['post'] = $post; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
		setup_postdata( $post );

		$html = function_exists( 'do_blocks' ) ? do_blocks( $raw ) : $raw;
		$html = do_shortcode( $html );

		$GLOBALS['post'] = $previous_post; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
		if ( $previous_post instanceof WP_Post ) {
			setup_postdata( $previous_post );
		} elseif ( $wp_query instanceof WP_Query ) {
			$wp_query->reset_postdata();
		}

		/**
		 * Filter the HTML that is scanned for a post.
		 *
		 * @param string  $html Rendered HTML.
		 * @param WP_Post $post Post.
		 */
		return (string) apply_filters( 'nvaa_scan_html', $html, $post );
	}

	/**
	 * Whether a post should be scanned.
	 *
	 * @param WP_Post $post Post.
	 * @return bool
	 */
	public static function is_scannable( WP_Post $post ) {
		return in_array( $post->post_type, NVAA_Settings::post_types(), true ) && in_array( $post->post_status, self::statuses(), true );
	}

	/**
	 * Scan a post and store the result.
	 *
	 * @param int|WP_Post $post Post.
	 * @return array|null Stored result, or null when the post is not scannable.
	 */
	public static function scan_post( $post ) {
		$post = get_post( $post );
		if ( ! $post || ! in_array( $post->post_type, NVAA_Settings::post_types(), true ) ) {
			return null;
		}

		$issues = self::scanner()->scan( self::render( $post ) );
		self::save( $post->ID, $issues );
		delete_transient( 'nvaa_widget_summary' );

		/**
		 * Fires after a post was scanned.
		 *
		 * @param int   $post_id Post id.
		 * @param array $issues  Issues found.
		 */
		do_action( 'nvaa_post_scanned', $post->ID, $issues );

		return self::get( $post->ID );
	}

	/**
	 * Save issues for a post.
	 *
	 * @param int   $post_id Post id.
	 * @param array $issues  Issues.
	 */
	public static function save( $post_id, array $issues ) {
		// Store only what is needed to rebuild the UI; titles and help come
		// from the rule registry so they follow the admin's language.
		$slim = array_map(
			static function ( $i ) {
				return array(
					'rule'    => $i['rule'],
					'detail'  => $i['detail'],
					'snippet' => $i['snippet'],
					'context' => $i['context'],
					'fp'      => isset( $i['fp'] ) ? $i['fp'] : '',
				);
			},
			$issues
		);

		update_post_meta( $post_id, self::META_ISSUES, wp_slash( wp_json_encode( $slim ) ) );
		update_post_meta( $post_id, self::META_SCANNED, time() );

		// Forget ignores for issues that no longer exist.
		$ignored = self::ignored( $post_id );
		if ( $ignored ) {
			$present = wp_list_pluck( $slim, 'fp' );
			$keep    = array_values( array_intersect( $ignored, $present ) );
			if ( count( $keep ) !== count( $ignored ) ) {
				self::store_ignored( $post_id, $keep );
			}
		}

		self::recount( $post_id );
	}

	/**
	 * Recalculate the stored counts and score of a post from its issues.
	 *
	 * @param int $post_id Post id.
	 */
	public static function recount( $post_id ) {
		$result = self::get( $post_id );
		if ( ! $result ) {
			return;
		}
		update_post_meta( $post_id, self::META_COUNTS, wp_slash( wp_json_encode( $result['counts'] ) ) );
		update_post_meta( $post_id, self::META_SCORE, $result['score'] );
	}

	/**
	 * Stored result for a post, with rule text re-attached.
	 *
	 * @param int $post_id Post id.
	 * @return array|null
	 */
	public static function get( $post_id ) {
		$scanned = (int) get_post_meta( $post_id, self::META_SCANNED, true );
		if ( ! $scanned ) {
			return null;
		}
		$stored  = json_decode( (string) get_post_meta( $post_id, self::META_ISSUES, true ), true );
		$ignored = self::ignored( $post_id );
		$issues  = array();
		foreach ( is_array( $stored ) ? $stored : array() as $item ) {
			$issue = self::hydrate( $item );
			if ( $issue ) {
				$issue['ignored'] = '' !== $issue['fp'] && in_array( $issue['fp'], $ignored, true );
				$issues[]         = $issue;
			}
		}
		$active = self::active( $issues );
		return array(
			'score'   => NVAA_Rules::score( $active ),
			'counts'  => self::count( $active ),
			'issues'  => $issues,
			'ignored' => count( $issues ) - count( $active ),
			'scanned' => $scanned,
		);
	}

	/**
	 * Issues that are not ignored.
	 *
	 * @param array $issues Issues.
	 * @return array
	 */
	public static function active( array $issues ) {
		return array_values(
			array_filter(
				$issues,
				static function ( $i ) {
					return empty( $i['ignored'] );
				}
			)
		);
	}

	/**
	 * Add rule titles, help and severity to a stored issue.
	 *
	 * @param array $item Stored issue.
	 * @return array|null
	 */
	public static function hydrate( array $item ) {
		if ( empty( $item['rule'] ) ) {
			return null;
		}
		$def = NVAA_Rules::get( $item['rule'] );
		if ( ! $def || in_array( $item['rule'], NVAA_Settings::disabled_rules(), true ) ) {
			return null;
		}
		return array(
			'rule'     => $item['rule'],
			'severity' => $def['severity'],
			'wcag'     => $def['wcag'],
			'title'    => $def['title'],
			'help'     => $def['help'],
			'detail'   => isset( $item['detail'] ) ? (string) $item['detail'] : '',
			'snippet'  => isset( $item['snippet'] ) ? (string) $item['snippet'] : '',
			'context'  => isset( $item['context'] ) && is_array( $item['context'] ) ? $item['context'] : array(),
			'fp'       => isset( $item['fp'] ) ? (string) $item['fp'] : '',
		);
	}

	/**
	 * Ignored issue fingerprints for a post.
	 *
	 * @param int $post_id Post id.
	 * @return string[]
	 */
	public static function ignored( $post_id ) {
		$list = get_post_meta( $post_id, self::META_IGNORED, true );
		return is_array( $list ) ? array_values( array_map( 'strval', $list ) ) : array();
	}

	/**
	 * Save ignored fingerprints.
	 *
	 * @param int      $post_id Post id.
	 * @param string[] $list    Fingerprints.
	 */
	private static function store_ignored( $post_id, array $list ) {
		if ( empty( $list ) ) {
			delete_post_meta( $post_id, self::META_IGNORED );
		} else {
			update_post_meta( $post_id, self::META_IGNORED, array_values( array_unique( $list ) ) );
		}
	}

	/**
	 * Ignore or restore one issue.
	 *
	 * @param int    $post_id Post id.
	 * @param string $fp      Fingerprint.
	 * @param bool   $ignore  Ignore (true) or restore (false).
	 * @return array|null Updated result.
	 */
	public static function set_ignored( $post_id, $fp, $ignore ) {
		$fp   = preg_replace( '/[^a-f0-9]/', '', (string) $fp );
		$list = self::ignored( $post_id );
		if ( $ignore ) {
			$list[] = $fp;
		} else {
			$list = array_diff( $list, array( $fp ) );
		}
		self::store_ignored( $post_id, $list );
		self::recount( $post_id );
		return self::get( $post_id );
	}

	/**
	 * Count issues by severity and rule.
	 *
	 * @param array $issues Issues.
	 * @return array
	 */
	public static function count( array $issues ) {
		$counts = array(
			'error'   => 0,
			'warning' => 0,
			'notice'  => 0,
			'rules'   => array(),
		);
		foreach ( $issues as $issue ) {
			$sev = isset( $issue['severity'] ) ? $issue['severity'] : NVAA_Rules::NOTICE;
			if ( isset( $counts[ $sev ] ) ) {
				++$counts[ $sev ];
			}
			$rule                     = $issue['rule'];
			$counts['rules'][ $rule ] = isset( $counts['rules'][ $rule ] ) ? $counts['rules'][ $rule ] + 1 : 1;
		}
		return $counts;
	}

	/**
	 * Remove all stored results for a post.
	 *
	 * @param int $post_id Post id.
	 */
	public static function clear( $post_id ) {
		foreach ( array( self::META_ISSUES, self::META_COUNTS, self::META_SCORE, self::META_SCANNED, self::META_IGNORED ) as $key ) {
			delete_post_meta( $post_id, $key );
		}
	}

	/**
	 * Ids of posts that should be scanned, in a stable order.
	 *
	 * @param int $offset Offset.
	 * @param int $limit  Limit.
	 * @return array{ids:int[],total:int}
	 */
	public static function scannable_ids( $offset, $limit ) {
		$types = NVAA_Settings::post_types();
		if ( empty( $types ) ) {
			return array(
				'ids'   => array(),
				'total' => 0,
			);
		}
		// Read directly so that language plugins do not hide translations
		// from the scan; total() counts them the same way.
		global $wpdb;
		$statuses  = self::statuses();
		$type_in   = implode( ',', array_fill( 0, count( $types ), '%s' ) );
		$status_in = implode( ',', array_fill( 0, count( $statuses ), '%s' ) );
		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders -- Placeholders are built above, one per value.
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT ID FROM {$wpdb->posts} WHERE post_type IN ($type_in) AND post_status IN ($status_in) ORDER BY ID ASC LIMIT %d OFFSET %d",
				array_merge( $types, $statuses, array( max( 1, (int) $limit ), max( 0, (int) $offset ) ) )
			)
		);
		// phpcs:enable
		return array(
			'ids'   => array_map( 'intval', $ids ),
			'total' => self::total(),
		);
	}

	/**
	 * Stored rows (id, type, title, counts) for every scanned post.
	 *
	 * @return array
	 */
	private static function rows() {
		global $wpdb;

		$types    = NVAA_Settings::post_types();
		$statuses = self::statuses();
		if ( ! $types ) {
			return array();
		}
		$type_in   = implode( ',', array_fill( 0, count( $types ), '%s' ) );
		$status_in = implode( ',', array_fill( 0, count( $statuses ), '%s' ) );

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		return (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT p.ID, p.post_type, p.post_title, c.meta_value AS counts
				FROM {$wpdb->posts} p
				INNER JOIN {$wpdb->postmeta} c ON c.post_id = p.ID AND c.meta_key = %s
				WHERE p.post_type IN ($type_in) AND p.post_status IN ($status_in)",
				array_merge( array( self::META_COUNTS ), $types, $statuses )
			)
		);
		// phpcs:enable
	}

	/**
	 * Number of posts that should be scanned.
	 *
	 * @return int
	 */
	public static function total() {
		global $wpdb;
		$types    = NVAA_Settings::post_types();
		$statuses = self::statuses();
		if ( ! $types ) {
			return 0;
		}
		$type_in   = implode( ',', array_fill( 0, count( $types ), '%s' ) );
		$status_in = implode( ',', array_fill( 0, count( $statuses ), '%s' ) );
		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders -- Placeholders are built above, one per value.
		return (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT COUNT(ID) FROM {$wpdb->posts} WHERE post_type IN ($type_in) AND post_status IN ($status_in)", array_merge( $types, $statuses ) )
		);
		// phpcs:enable
	}

	/**
	 * Ids of the posts the current user may read, out of the given types
	 * and statuses. Returns null when the user may read all of them, so
	 * callers can skip filtering.
	 *
	 * @param string[]|null $types    Post types; the checked types when null.
	 * @param string[]|null $statuses Statuses; the checked statuses when null.
	 * @return int[]|null
	 */
	public static function readable_ids( $types = null, $statuses = null ) {
		return self::permitted_ids( 'read', $types, $statuses );
	}

	/**
	 * Ids of the checked posts the current user may edit, or null when the
	 * user may edit all of them. Scanning saves results on the post, so a
	 * scan started by a user only covers these.
	 *
	 * @return int[]|null
	 */
	public static function editable_ids() {
		return self::permitted_ids( 'edit' );
	}

	/**
	 * Whether the current user may see a post's content and report. The
	 * text of a password-protected post is only shown to its editors.
	 *
	 * @param int $post_id Post id.
	 * @return bool
	 */
	public static function can_read( $post_id ) {
		$post = get_post( (int) $post_id );
		if ( ! $post || ! current_user_can( 'read_post', $post->ID ) ) {
			return false;
		}
		return '' === (string) $post->post_password || current_user_can( 'edit_post', $post->ID );
	}

	/**
	 * Ids the current user may read or edit, out of the given types and
	 * statuses. Null means all of them.
	 *
	 * @param string        $action   'read' or 'edit'.
	 * @param string[]|null $types    Post types; the checked types when null.
	 * @param string[]|null $statuses Statuses; the checked statuses when null.
	 * @return int[]|null
	 */
	private static function permitted_ids( $action, $types = null, $statuses = null ) {
		static $cache = array();

		$types    = null === $types ? NVAA_Settings::post_types() : array_values( (array) $types );
		$statuses = null === $statuses ? self::statuses() : array_values( (array) $statuses );
		$key      = $action . '|' . get_current_user_id() . '|' . implode( ',', $types ) . '|' . implode( ',', $statuses );
		if ( array_key_exists( $key, $cache ) ) {
			return $cache[ $key ];
		}
		if ( ! $types || ! $statuses ) {
			$cache[ $key ] = null;
			return null;
		}

		global $wpdb;
		$type_in   = implode( ',', array_fill( 0, count( $types ), '%s' ) );
		$status_in = implode( ',', array_fill( 0, count( $statuses ), '%s' ) );
		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders -- Placeholders are built above, one per value.
		$all = array_map(
			'intval',
			$wpdb->get_col(
				$wpdb->prepare( "SELECT ID FROM {$wpdb->posts} WHERE post_type IN ($type_in) AND post_status IN ($status_in) ORDER BY ID ASC", array_merge( $types, $statuses ) )
			)
		);
		// phpcs:enable

		$permitted = array();
		foreach ( array_chunk( $all, 200 ) as $chunk ) {
			_prime_post_caches( $chunk, false, false );
			foreach ( $chunk as $id ) {
				if ( 'edit' === $action ? current_user_can( 'edit_post', $id ) : self::can_read( $id ) ) {
					$permitted[] = $id;
				}
			}
		}

		$cache[ $key ] = count( $permitted ) === count( $all ) ? null : $permitted;
		return $cache[ $key ];
	}

	/**
	 * Whether the current user may read every checked post. Site-wide
	 * figures (score history, the cached dashboard summary) are only
	 * shown to these users.
	 *
	 * @return bool
	 */
	public static function user_reads_all() {
		return null === self::readable_ids();
	}

	/**
	 * Site-wide summary of stored results.
	 *
	 * @param bool $for_user Only count posts the current user may read.
	 * @return array
	 */
	public static function summary( $for_user = false ) {
		$rows    = self::rows();
		$allowed = $for_user ? self::readable_ids() : null;
		$total   = null === $allowed ? self::total() : count( $allowed );
		if ( null !== $allowed ) {
			$allowed = array_flip( $allowed );
			$rows    = array_filter(
				$rows,
				static function ( $row ) use ( $allowed ) {
					return isset( $allowed[ (int) $row->ID ] );
				}
			);
		}

		$disabled = NVAA_Settings::disabled_rules();
		$rules    = NVAA_Rules::all();
		$sum      = 0;
		$out      = array(
			'error'   => 0,
			'warning' => 0,
			'notice'  => 0,
		);
		$by_rule      = array();
		$by_type      = array();
		$by_principle = array_fill_keys( array_keys( NVAA_Rules::principles() ), 0 );
		$by_category  = array_fill_keys( array_keys( NVAA_Rules::categories() ), 0 );
		$buckets      = array(
			'good' => 0,
			'fair' => 0,
			'poor' => 0,
		);
		$worst        = array();
		$clean        = 0;

		foreach ( $rows as $row ) {
			$counts = json_decode( (string) $row->counts, true );
			$sev    = array(
				'error'   => 0,
				'warning' => 0,
				'notice'  => 0,
			);
			if ( is_array( $counts ) && ! empty( $counts['rules'] ) ) {
				foreach ( $counts['rules'] as $rule => $n ) {
					if ( ! isset( $rules[ $rule ] ) || in_array( $rule, $disabled, true ) ) {
						continue;
					}
					$n                  = (int) $n;
					$by_rule[ $rule ]   = ( isset( $by_rule[ $rule ] ) ? $by_rule[ $rule ] : 0 ) + $n;
					$s                  = $rules[ $rule ]['severity'];
					$sev[ $s ]         += $n;
					$out[ $s ]         += $n;
					$p                  = isset( $rules[ $rule ]['principle'] ) ? $rules[ $rule ]['principle'] : substr( $rules[ $rule ]['wcag'], 0, 1 );
					$by_principle[ $p ] = ( isset( $by_principle[ $p ] ) ? $by_principle[ $p ] : 0 ) + $n;
					$c                  = isset( $rules[ $rule ]['category'] ) ? $rules[ $rule ]['category'] : 'structure';
					$by_category[ $c ]  = ( isset( $by_category[ $c ] ) ? $by_category[ $c ] : 0 ) + $n;
				}
			}
			$score = NVAA_Rules::score_from_counts( $sev );
			$sum  += $score;
			if ( 0 === array_sum( $sev ) ) {
				++$clean;
			}
			$buckets[ $score >= 90 ? 'good' : ( $score >= 60 ? 'fair' : 'poor' ) ]++;

			$type = $row->post_type;
			if ( ! isset( $by_type[ $type ] ) ) {
				$obj              = get_post_type_object( $type );
				$by_type[ $type ] = array(
					'label'   => $obj ? $obj->labels->name : $type,
					'scanned' => 0,
					'sum'     => 0,
					'issues'  => 0,
				);
			}
			++$by_type[ $type ]['scanned'];
			$by_type[ $type ]['sum']    += $score;
			$by_type[ $type ]['issues'] += array_sum( $sev );

			if ( $score < 100 ) {
				$worst[] = array(
					'id'    => (int) $row->ID,
					'title' => html_entity_decode( '' !== $row->post_title ? $row->post_title : __( '(no title)', 'neatve-access-audit' ), ENT_QUOTES, 'UTF-8' ),
					'score' => $score,
				);
			}
		}

		foreach ( $by_type as $type => $t ) {
			$by_type[ $type ]['score'] = $t['scanned'] ? (int) round( $t['sum'] / $t['scanned'] ) : null;
			unset( $by_type[ $type ]['sum'] );
		}

		usort(
			$worst,
			static function ( $a, $b ) {
				return $a['score'] - $b['score'];
			}
		);

		arsort( $by_rule );
		$scanned = count( $rows );

		return array(
			'score'        => $scanned ? (int) round( $sum / $scanned ) : null,
			'scanned'      => $scanned,
			'total'        => $total,
			'clean'        => $clean,
			'counts'       => $out,
			'by_rule'      => $by_rule,
			'by_type'      => $by_type,
			'by_principle' => $by_principle,
			'by_category'  => $by_category,
			'buckets'      => $buckets,
			'worst'        => array_slice( $worst, 0, 5 ),
			'last_scan'    => (int) get_option( self::OPTION_LAST, 0 ),
		);
	}

	/**
	 * Every open issue on the site, for CSV export. Generator keeps
	 * memory flat on big sites.
	 *
	 * @param bool $for_user Only include posts the current user may read.
	 * @return Generator
	 */
	public static function export_rows( $for_user = false ) {
		$allowed = $for_user ? self::readable_ids() : null;
		$allowed = null === $allowed ? null : array_flip( $allowed );
		$offset  = 0;
		do {
			$batch = self::scannable_ids( $offset, 100 );
			foreach ( $batch['ids'] as $id ) {
				if ( null !== $allowed && ! isset( $allowed[ $id ] ) ) {
					continue;
				}
				$result = self::get( $id );
				if ( ! $result ) {
					continue;
				}
				foreach ( $result['issues'] as $issue ) {
					yield array(
						'post_id'  => $id,
						'title'    => html_entity_decode( get_the_title( $id ), ENT_QUOTES, 'UTF-8' ),
						'url'      => (string) get_permalink( $id ),
						'type'     => get_post_type( $id ),
						'severity' => $issue['severity'],
						'rule'     => $issue['rule'],
						'wcag'     => $issue['wcag'],
						'problem'  => $issue['title'],
						'detail'   => $issue['detail'],
						'snippet'  => $issue['snippet'],
						'ignored'  => $issue['ignored'] ? 'yes' : 'no',
					);
				}
			}
			$offset += count( $batch['ids'] );
		} while ( ! empty( $batch['ids'] ) && $offset < $batch['total'] );
	}
}
