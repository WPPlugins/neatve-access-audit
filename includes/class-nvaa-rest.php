<?php
/**
 * REST API used by the admin screen and the editor panel.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registers routes under /wp-json/nvaa/v1.
 */
class NVAA_REST {

	const NS         = 'nvaa/v1';
	const BATCH_SIZE = 15;

	/**
	 * Register routes.
	 */
	public static function register() {
		$view   = array( __CLASS__, 'can_view' );
		$manage = array( __CLASS__, 'can_manage' );

		self::route( '/summary', 'GET', 'summary', $view );

		self::route(
			'/seo/posts',
			'GET',
			'seo_posts',
			$view,
			array(
				'page'   => array(
					'type'    => 'integer',
					'default' => 1,
					'minimum' => 1,
				),
				'search' => array(
					'type'    => 'string',
					'default' => '',
				),
				'filter' => array(
					'type'    => 'string',
					'default' => 'all',
					'enum'    => array( 'all', 'todo', 'description', 'title', 'image', 'noindex' ),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/seo/posts/(?P<id>\d+)',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( __CLASS__, 'seo_save' ),
				'permission_callback' => array( __CLASS__, 'can_edit_from_route' ),
				'args'                => array(
					'title'       => array( 'type' => 'string' ),
					'description' => array( 'type' => 'string' ),
					'noindex'     => array( 'type' => 'boolean' ),
				),
			)
		);

		self::route(
			'/scan/batch',
			'POST',
			'scan_batch',
			array( __CLASS__, 'can_scan' ),
			array(
				'offset' => array(
					'type'    => 'integer',
					'default' => 0,
					'minimum' => 0,
				),
			)
		);

		self::route(
			'/scan/content',
			'POST',
			'scan_content',
			array( __CLASS__, 'can_edit_from_request' ),
			array(
				'content' => array(
					'type'     => 'string',
					'required' => true,
				),
				'post_id' => array(
					'type'    => 'integer',
					'default' => 0,
				),
			)
		);

		self::route(
			'/posts',
			'GET',
			'posts',
			$view,
			array(
				'page'      => array(
					'type'    => 'integer',
					'default' => 1,
					'minimum' => 1,
				),
				'per_page'  => array(
					'type'    => 'integer',
					'default' => 20,
					'minimum' => 1,
					'maximum' => 100,
				),
				'rule'      => array(
					'type'    => 'string',
					'default' => '',
				),
				'severity'  => array(
					'type'    => 'string',
					'default' => '',
					'enum'    => array( '', 'error', 'warning', 'notice' ),
				),
				'post_type' => array(
					'type'    => 'string',
					'default' => '',
				),
				'search'    => array(
					'type'    => 'string',
					'default' => '',
				),
				'include'   => array(
					'type'    => 'integer',
					'default' => 0,
					'minimum' => 0,
				),
				'show'      => array(
					'type'    => 'string',
					'default' => 'issues',
					'enum'    => array( 'issues', 'clean', 'all' ),
				),
				'orderby'   => array(
					'type'    => 'string',
					'default' => 'score',
					'enum'    => array( 'score', 'scanned', 'title', 'modified' ),
				),
				'order'     => array(
					'type'    => 'string',
					'default' => 'asc',
					'enum'    => array( 'asc', 'desc' ),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/posts/(?P<id>\d+)',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( __CLASS__, 'post_detail' ),
					'permission_callback' => array( __CLASS__, 'can_edit_from_route' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( __CLASS__, 'rescan_post' ),
					'permission_callback' => array( __CLASS__, 'can_edit_from_route' ),
				),
			)
		);

		self::route(
			'/posts/(?P<id>\d+)/ignore',
			'POST',
			'ignore_issue',
			array( __CLASS__, 'can_edit_from_route' ),
			array(
				'fp'     => array(
					'type'     => 'string',
					'required' => true,
					'pattern'  => '^[a-f0-9]{6,32}$',
				),
				'ignore' => array(
					'type'    => 'boolean',
					'default' => true,
				),
			)
		);

		self::route(
			'/media',
			'GET',
			'media',
			array( __CLASS__, 'can_upload' ),
			array(
				'page'     => array(
					'type'    => 'integer',
					'default' => 1,
					'minimum' => 1,
				),
				'per_page' => array(
					'type'    => 'integer',
					'default' => 24,
					'minimum' => 1,
					'maximum' => 100,
				),
				'filter'   => array(
					'type'    => 'string',
					'default' => 'missing',
					'enum'    => array( 'missing', 'all', 'decorative' ),
				),
				'search'   => array(
					'type'    => 'string',
					'default' => '',
				),
			)
		);

		self::route(
			'/media/(?P<id>\d+)',
			'POST',
			'update_media',
			array( __CLASS__, 'can_edit_from_route' ),
			array(
				'alt'         => array(
					'type'    => 'string',
					'default' => '',
				),
				'apply_posts' => array(
					'type'    => 'boolean',
					'default' => true,
				),
				'decorative'  => array(
					'type'    => 'boolean',
					'default' => false,
				),
			)
		);

		self::route(
			'/media/bulk',
			'POST',
			'bulk_media',
			array( __CLASS__, 'can_upload' ),
			array(
				'items'       => array(
					'type'     => 'array',
					'required' => true,
					'maxItems' => 100,
					'items'    => array(
						'type'       => 'object',
						'properties' => array(
							'id'         => array( 'type' => 'integer' ),
							'alt'        => array( 'type' => 'string' ),
							'decorative' => array( 'type' => 'boolean' ),
						),
					),
				),
				'apply_posts' => array(
					'type'    => 'boolean',
					'default' => true,
				),
			)
		);

		register_rest_route(
			self::NS,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( __CLASS__, 'get_settings' ),
					'permission_callback' => $manage,
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( __CLASS__, 'update_settings' ),
					'permission_callback' => $manage,
				),
			)
		);
		self::route( '/settings/reset', 'POST', 'reset_settings', $manage );
		self::route( '/settings/import', 'POST', 'import_settings', $manage );

		self::route(
			'/export',
			'GET',
			'export',
			$view,
			array(
				'format' => array(
					'type'    => 'string',
					'default' => 'csv',
					'enum'    => array( 'csv', 'json', 'settings' ),
				),
			)
		);

		self::route( '/report/test', 'POST', 'test_report', $manage );
		self::route( '/history/clear', 'POST', 'clear_history', $manage );

		register_rest_route(
			self::NS,
			'/statement',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( __CLASS__, 'get_statement' ),
					'permission_callback' => array( __CLASS__, 'can_manage_statement' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( __CLASS__, 'create_statement' ),
					'permission_callback' => array( __CLASS__, 'can_manage_statement' ),
				),
			)
		);
		self::route( '/statement/preview', 'POST', 'preview_statement', array( __CLASS__, 'can_manage_statement' ) );
	}

	/**
	 * Shorthand for a single-method route.
	 *
	 * @param string   $path       Path.
	 * @param string   $method     GET or POST.
	 * @param string   $callback   Method name on this class.
	 * @param callable $permission Permission callback.
	 * @param array    $args       Arguments.
	 */
	private static function route( $path, $method, $callback, $permission, array $args = array() ) {
		register_rest_route(
			self::NS,
			$path,
			array(
				'methods'             => 'GET' === $method ? WP_REST_Server::READABLE : WP_REST_Server::CREATABLE,
				'callback'            => array( __CLASS__, $callback ),
				'permission_callback' => $permission,
				'args'                => $args,
			)
		);
	}

	/* -------------------------------------------------------------- */
	/* Permissions                                                     */
	/* -------------------------------------------------------------- */

	/**
	 * Can see the site report.
	 *
	 * @return bool
	 */
	public static function can_view() {
		return current_user_can( NVAA_Admin::view_capability() );
	}

	/**
	 * Can start a scan. Scanning saves results on posts, so seeing the
	 * report is not enough: the user must be able to edit at least one
	 * checked post. scan_batch() then only touches posts they can edit.
	 *
	 * @return bool
	 */
	public static function can_scan() {
		return self::can_view() && array() !== NVAA_Store::editable_ids();
	}

	/**
	 * Can change settings.
	 *
	 * @return bool
	 */
	public static function can_manage() {
		return current_user_can( 'manage_options' );
	}

	/**
	 * Can upload (needed to see the media list).
	 *
	 * @return bool
	 */
	public static function can_upload() {
		return current_user_can( 'upload_files' );
	}

	/**
	 * Can use the statement generator. The saved answers are site-wide
	 * settings (contact details, known issues) and the page is a public
	 * legal notice, so this is limited to administrators.
	 *
	 * @return bool
	 */
	public static function can_manage_statement() {
		return current_user_can( 'manage_options' ) && current_user_can( 'edit_pages' );
	}

	/**
	 * Can read a post (used to filter lists and counts).
	 *
	 * @param int $post_id Post id.
	 * @return bool
	 */
	public static function can_read( $post_id ) {
		return NVAA_Store::can_read( $post_id );
	}

	/**
	 * Can edit the post in the route.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return bool
	 */
	public static function can_edit_from_route( WP_REST_Request $request ) {
		return current_user_can( 'edit_post', (int) $request['id'] );
	}

	/**
	 * Can edit the post passed in the body (or posts in general for new ones).
	 *
	 * @param WP_REST_Request $request Request.
	 * @return bool
	 */
	public static function can_edit_from_request( WP_REST_Request $request ) {
		$id = (int) $request['post_id'];
		return $id ? current_user_can( 'edit_post', $id ) : current_user_can( 'edit_posts' );
	}

	/* -------------------------------------------------------------- */
	/* Report                                                          */
	/* -------------------------------------------------------------- */

	/**
	 * Site summary with everything the dashboard needs.
	 *
	 * @return WP_REST_Response
	 */
	public static function summary() {
		$data               = NVAA_Store::summary( true );
		$data['rules']      = NVAA_Rules::for_client();
		$data['history']    = NVAA_Store::user_reads_all() ? NVAA_History::all() : array();
		$data['disabled']   = NVAA_Settings::disabled_rules();
		$data['background'] = null !== NVAA_Cron::state();
		$data['schedule']   = NVAA_Settings::get()['schedule'];
		$next               = wp_next_scheduled( NVAA_Cron::HOOK_START );
		$data['nextRun']    = $next ? (int) $next : 0;
		return rest_ensure_response( $data );
	}

	/**
	 * Scan the next batch of posts. The client calls this repeatedly with
	 * the returned offset until done is true, so no request runs long.
	 *
	 * Saving a result replaces the stored issues and forgets ignored issues
	 * that are gone, so only posts the user can edit are scanned.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function scan_batch( WP_REST_Request $request ) {
		$offset   = (int) $request['offset'];
		$editable = NVAA_Store::editable_ids();
		if ( null === $editable ) {
			$batch = NVAA_Store::scannable_ids( $offset, self::BATCH_SIZE );
		} else {
			// Users who cannot edit every post only scan, and only see the
			// count of, the posts they can edit.
			$batch = array(
				'ids'   => array_slice( $editable, $offset, self::BATCH_SIZE ),
				'total' => count( $editable ),
			);
		}

		foreach ( $batch['ids'] as $id ) {
			if ( current_user_can( 'edit_post', $id ) ) {
				NVAA_Store::scan_post( $id );
			}
		}

		$next = $offset + count( $batch['ids'] );
		$done = empty( $batch['ids'] ) || $next >= $batch['total'];
		// Site-wide figures are only recorded when the scan covered the site.
		if ( $done && null === $editable && NVAA_Store::user_reads_all() ) {
			update_option( NVAA_Store::OPTION_LAST, time(), false );
			NVAA_History::record();
		}

		return rest_ensure_response(
			array(
				'offset' => $next,
				'total'  => $batch['total'],
				'done'   => $done,
			)
		);
	}

	/**
	 * Scan unsaved editor content without storing it.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function scan_content( WP_REST_Request $request ) {
		$post_id = (int) $request['post_id'];
		$post    = $post_id ? get_post( $post_id ) : null;
		if ( ! $post ) {
			$post = new WP_Post(
				(object) array(
					'ID'           => 0,
					'post_type'    => 'post',
					'post_content' => '',
					'filter'       => 'raw',
				)
			);
		}

		$html    = NVAA_Store::render( $post, (string) $request['content'] );
		$issues  = NVAA_Store::scanner()->scan( $html );
		$ignored = $post_id ? NVAA_Store::ignored( $post_id ) : array();
		foreach ( $issues as &$issue ) {
			$issue['ignored'] = in_array( $issue['fp'], $ignored, true );
		}
		unset( $issue );
		$active = NVAA_Store::active( $issues );

		return rest_ensure_response(
			array(
				'score'   => NVAA_Rules::score( $active ),
				'counts'  => NVAA_Store::count( $active ),
				'issues'  => $issues,
				'ignored' => count( $issues ) - count( $active ),
				'gate'    => NVAA_Settings::get()['publish_gate'],
			)
		);
	}

	/**
	 * Paginated, filterable list of scanned posts.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function posts( WP_REST_Request $request ) {
		$types = NVAA_Settings::post_types();
		$type  = sanitize_key( (string) $request['post_type'] );
		if ( '' !== $type ) {
			$types = in_array( $type, $types, true ) ? array( $type ) : array();
		}
		if ( empty( $types ) ) {
			return self::paged( array(), 0, 1 );
		}

		$meta_query = array(
			'relation' => 'AND',
			'score'    => array(
				'key'     => NVAA_Store::META_SCORE,
				'compare' => 'EXISTS',
				'type'    => 'NUMERIC',
			),
		);

		$show = (string) $request['show'];
		if ( 'issues' === $show ) {
			$meta_query[] = array(
				'key'     => NVAA_Store::META_SCORE,
				'value'   => 100,
				'compare' => '<',
				'type'    => 'NUMERIC',
			);
		} elseif ( 'clean' === $show ) {
			$meta_query[] = array(
				'key'     => NVAA_Store::META_SCORE,
				'value'   => 100,
				'compare' => '=',
				'type'    => 'NUMERIC',
			);
		}

		$rule = sanitize_key( (string) $request['rule'] );
		if ( '' !== $rule && NVAA_Rules::get( $rule ) ) {
			$meta_query[] = array(
				'key'     => NVAA_Store::META_COUNTS,
				'value'   => '"' . $rule . '":',
				'compare' => 'LIKE',
			);
		}

		$severity = (string) $request['severity'];
		if ( '' !== $severity ) {
			$meta_query[] = array(
				'key'     => NVAA_Store::META_COUNTS,
				'value'   => '"' . $severity . '":0,',
				'compare' => 'NOT LIKE',
			);
		}

		$order   = 'desc' === $request['order'] ? 'DESC' : 'ASC';
		$orderby = array( 'ID' => 'DESC' );
		switch ( $request['orderby'] ) {
			case 'title':
				$orderby = array( 'title' => $order );
				break;
			case 'modified':
				$orderby = array( 'modified' => $order );
				break;
			case 'scanned':
				$meta_query['scanned'] = array(
					'key'     => NVAA_Store::META_SCANNED,
					'compare' => 'EXISTS',
					'type'    => 'NUMERIC',
				);
				$orderby               = array(
					'scanned' => $order,
					'ID'      => 'DESC',
				);
				break;
			default:
				$orderby = array(
					'score' => $order,
					'ID'    => 'DESC',
				);
		}

		$args = array(
			'post_type'      => $types,
			'post_status'    => NVAA_Store::statuses(),
			'posts_per_page' => (int) $request['per_page'],
			'paged'          => (int) $request['page'],
			'orderby'        => $orderby,
			'meta_query'     => $meta_query, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
		);
		if ( '' !== (string) $request['search'] ) {
			$args['s'] = sanitize_text_field( (string) $request['search'] );
		}
		if ( (int) $request['include'] > 0 ) {
			$args['post__in'] = array( (int) $request['include'] );
		}
		$readable = NVAA_Store::readable_ids( $types );
		if ( null !== $readable ) {
			$args['post__in'] = isset( $args['post__in'] ) ? array_values( array_intersect( $args['post__in'], $readable ) ) : $readable;
			if ( empty( $args['post__in'] ) ) {
				return self::paged( array(), 0, 1 );
			}
		}

		$q     = new WP_Query( $args );
		$items = array();
		foreach ( $q->posts as $post ) {
			if ( ! self::can_read( $post->ID ) ) {
				continue;
			}
			$result  = NVAA_Store::get( $post->ID );
			$type    = get_post_type_object( $post->post_type );
			$items[] = array(
				'id'        => $post->ID,
				'title'     => html_entity_decode( get_the_title( $post ) ?: __( '(no title)', 'neatve-access-audit' ), ENT_QUOTES, 'UTF-8' ),
				'type'      => $post->post_type,
				'typeLabel' => $type ? $type->labels->singular_name : $post->post_type,
				'status'    => $post->post_status,
				'editLink'  => current_user_can( 'edit_post', $post->ID ) ? (string) get_edit_post_link( $post->ID, 'raw' ) : '',
				'viewLink'  => (string) get_permalink( $post ),
				'score'     => $result ? $result['score'] : null,
				'counts'    => $result ? $result['counts'] : null,
				'ignored'   => $result ? $result['ignored'] : 0,
				'scanned'   => $result ? $result['scanned'] : 0,
				'modified'  => strtotime( $post->post_modified_gmt . ' UTC' ),
			);
		}

		return self::paged( $items, (int) $q->found_posts, (int) $q->max_num_pages );
	}

	/**
	 * Stored issues for one post.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function post_detail( WP_REST_Request $request ) {
		$result = NVAA_Store::get( (int) $request['id'] );
		if ( ! $result ) {
			return new WP_Error( 'nvaa_not_scanned', __( 'This post has not been scanned yet.', 'neatve-access-audit' ), array( 'status' => 404 ) );
		}
		return rest_ensure_response( $result );
	}

	/**
	 * Rescan one post now.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rescan_post( WP_REST_Request $request ) {
		$result = NVAA_Store::scan_post( (int) $request['id'] );
		if ( ! $result ) {
			return new WP_Error( 'nvaa_not_scannable', __( 'This content type is not being checked. You can turn it on in Settings.', 'neatve-access-audit' ), array( 'status' => 400 ) );
		}
		return rest_ensure_response( $result );
	}

	/**
	 * Ignore (or restore) one issue on a post.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function ignore_issue( WP_REST_Request $request ) {
		$result = NVAA_Store::set_ignored( (int) $request['id'], (string) $request['fp'], (bool) $request['ignore'] );
		if ( ! $result ) {
			return new WP_Error( 'nvaa_not_scanned', __( 'This post has not been scanned yet.', 'neatve-access-audit' ), array( 'status' => 404 ) );
		}
		return rest_ensure_response( $result );
	}

	/* -------------------------------------------------------------- */
	/* Media                                                           */
	/* -------------------------------------------------------------- */

	/**
	 * Images in the media library.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function media( WP_REST_Request $request ) {
		$args = array(
			'post_type'      => 'attachment',
			'post_status'    => 'inherit',
			'post_mime_type' => 'image',
			'posts_per_page' => (int) $request['per_page'],
			'paged'          => (int) $request['page'],
			'orderby'        => 'date',
			'order'          => 'DESC',
		);

		switch ( $request['filter'] ) {
			case 'decorative':
				$args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
					array(
						'key'     => '_nvaa_decorative',
						'compare' => 'EXISTS',
					),
				);
				break;
			case 'all':
				break;
			default:
				$args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
					'relation' => 'AND',
					array(
						'relation' => 'OR',
						array(
							'key'     => '_wp_attachment_image_alt',
							'compare' => 'NOT EXISTS',
						),
						array(
							'key'   => '_wp_attachment_image_alt',
							'value' => '',
						),
					),
					array(
						'key'     => '_nvaa_decorative',
						'compare' => 'NOT EXISTS',
					),
				);
		}

		if ( '' !== (string) $request['search'] ) {
			$args['s'] = sanitize_text_field( (string) $request['search'] );
		}

		$hidden = self::unreadable_attachments();
		if ( $hidden ) {
			$args['post__not_in'] = $hidden; // phpcs:ignore WordPressVIPMinimum.Performance.WPQueryParams.PostNotIn_post__not_in
		}

		$q     = new WP_Query( $args );
		$items = array();
		foreach ( $q->posts as $att ) {
			if ( ! self::can_read( $att->ID ) ) {
				continue;
			}
			$thumb   = wp_get_attachment_image_src( $att->ID, 'medium' );
			$file    = get_attached_file( $att->ID );
			$meta    = wp_get_attachment_metadata( $att->ID );
			$items[] = array(
				'id'         => $att->ID,
				'title'      => html_entity_decode( get_the_title( $att ), ENT_QUOTES, 'UTF-8' ),
				'filename'   => $file ? wp_basename( $file ) : '',
				'thumb'      => $thumb ? $thumb[0] : wp_get_attachment_url( $att->ID ),
				'alt'        => (string) get_post_meta( $att->ID, '_wp_attachment_image_alt', true ),
				'caption'    => wp_strip_all_tags( $att->post_excerpt ),
				'decorative' => (bool) get_post_meta( $att->ID, '_nvaa_decorative', true ),
				'width'      => isset( $meta['width'] ) ? (int) $meta['width'] : 0,
				'height'     => isset( $meta['height'] ) ? (int) $meta['height'] : 0,
				'date'       => get_the_date( '', $att ),
				'usedIn'     => count( array_filter( self::posts_using_image( $att->ID ), array( __CLASS__, 'can_read' ) ) ),
				'canEdit'    => current_user_can( 'edit_post', $att->ID ),
				'editLink'   => (string) get_edit_post_link( $att->ID, 'raw' ),
			);
		}

		return self::paged( $items, (int) $q->found_posts, (int) $q->max_num_pages );
	}

	/**
	 * Save alt text for one image.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function update_media( WP_REST_Request $request ) {
		$result = self::save_alt( (int) $request['id'], (string) $request['alt'], (bool) $request['decorative'], (bool) $request['apply_posts'] );
		return is_wp_error( $result ) ? $result : rest_ensure_response( $result );
	}

	/**
	 * Save alt text for many images at once.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function bulk_media( WP_REST_Request $request ) {
		$results = array();
		$errors  = array();
		foreach ( (array) $request['items'] as $item ) {
			$id = isset( $item['id'] ) ? (int) $item['id'] : 0;
			if ( ! $id || ! current_user_can( 'edit_post', $id ) ) {
				$errors[ $id ] = __( 'You cannot edit this image.', 'neatve-access-audit' );
				continue;
			}
			$r = self::save_alt( $id, isset( $item['alt'] ) ? (string) $item['alt'] : '', ! empty( $item['decorative'] ), (bool) $request['apply_posts'] );
			if ( is_wp_error( $r ) ) {
				$errors[ $id ] = $r->get_error_message();
			} else {
				$results[] = $r;
			}
		}
		return rest_ensure_response(
			array(
				'saved'        => $results,
				'errors'       => $errors,
				'postsUpdated' => array_sum( wp_list_pluck( $results, 'postsUpdated' ) ),
			)
		);
	}

	/**
	 * Save alt text (or the decorative flag) and optionally fill it into
	 * posts that show the image without alt text.
	 *
	 * @param int    $id          Attachment id.
	 * @param string $alt         Alt text.
	 * @param bool   $decorative  Mark as decorative instead.
	 * @param bool   $apply_posts Fill into posts.
	 * @return array|WP_Error
	 */
	private static function save_alt( $id, $alt, $decorative, $apply_posts ) {
		$att = get_post( $id );
		if ( ! $att || 'attachment' !== $att->post_type || ! wp_attachment_is_image( $id ) ) {
			return new WP_Error( 'nvaa_not_image', __( 'That is not an image.', 'neatve-access-audit' ), array( 'status' => 404 ) );
		}

		if ( $decorative ) {
			update_post_meta( $id, '_nvaa_decorative', 1 );
			return array(
				'id'           => $id,
				'decorative'   => true,
				'postsUpdated' => 0,
			);
		}

		$alt = trim( sanitize_text_field( $alt ) );
		if ( '' === $alt ) {
			return new WP_Error( 'nvaa_empty_alt', __( 'Write a short description first, or mark the image as decorative.', 'neatve-access-audit' ), array( 'status' => 400 ) );
		}

		update_post_meta( $id, '_wp_attachment_image_alt', $alt );
		delete_post_meta( $id, '_nvaa_decorative' );

		$updated = 0;
		if ( $apply_posts ) {
			foreach ( self::posts_using_image( $id ) as $post_id ) {
				if ( ! current_user_can( 'edit_post', $post_id ) ) {
					continue;
				}
				if ( self::fill_alt_in_post( $post_id, $id, $alt ) ) {
					++$updated;
					NVAA_Store::scan_post( $post_id );
				}
			}
		}

		return array(
			'id'           => $id,
			'alt'          => $alt,
			'decorative'   => false,
			'postsUpdated' => $updated,
		);
	}

	/* -------------------------------------------------------------- */
	/* Settings, export, reports                                       */
	/* -------------------------------------------------------------- */

	/**
	 * Settings with the lists the form needs.
	 *
	 * @return WP_REST_Response
	 */
	public static function get_settings() {
		return rest_ensure_response(
			array(
				'settings'   => NVAA_Settings::get(),
				'defaults'   => NVAA_Settings::defaults(),
				'postTypes'  => NVAA_Settings::available_post_types(),
				'statuses'   => NVAA_Settings::available_statuses(),
				'rules'      => NVAA_Rules::for_client(),
				'categories' => NVAA_Rules::categories(),
				'adminEmail' => get_option( 'admin_email' ),
				'seo'        => NVAA_SEO::admin_context(),
			)
		);
	}

	/**
	 * Posts with their search and social fields.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function seo_posts( WP_REST_Request $request ) {
		$filter   = (string) $request['filter'];
		$page     = max( 1, (int) $request['page'] );
		$per_page = 20;
		$partial  = false;
		$statuses = array( 'publish', 'future', 'private' );
		$args     = array(
			'post_type'   => NVAA_Settings::post_types(),
			'post_status' => $statuses,
			'orderby'     => array(
				'modified' => 'DESC',
				'ID'       => 'DESC',
			),
			's'           => (string) $request['search'],
		);
		$readable = NVAA_Store::readable_ids( $args['post_type'], $statuses );
		if ( null !== $readable ) {
			$args['post__in'] = $readable ? $readable : array( 0 );
		}

		if ( 'all' === $filter || 'noindex' === $filter ) {
			if ( 'noindex' === $filter ) {
				$args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery
					array(
						'key'   => NVAA_SEO::META_NOINDEX,
						'value' => '1',
					),
				);
			}
			$args['posts_per_page'] = $per_page;
			$args['paged']          = $page;
			$query                  = new WP_Query( $args );
			$posts                  = $query->posts;
			$total                  = (int) $query->found_posts;
			$pages                  = (int) $query->max_num_pages;
		} else {
			// These depend on computed values, so every post is checked.
			$found = self::seo_matches( $args, $filter );
			$ids   = $found['ids'];
			$total = count( $ids );
			$pages = (int) ceil( $total / $per_page );
			$posts = array_filter( array_map( 'get_post', array_slice( $ids, ( $page - 1 ) * $per_page, $per_page ) ) );

			$partial = $found['partial'];
		}

		$rows = array();
		foreach ( $posts as $post ) {
			if ( self::can_read( $post->ID ) ) {
				$rows[] = NVAA_SEO::row( $post );
			}
		}
		return rest_ensure_response(
			array(
				'items'   => $rows,
				'total'   => $total,
				'pages'   => $pages,
				'partial' => $partial,
				'context' => NVAA_SEO::admin_context(),
			)
		);
	}

	/**
	 * Ids of the posts that fail a computed check, read in batches.
	 *
	 * @param array  $args   Query arguments.
	 * @param string $filter todo, description, title or image.
	 * @return array{ids:int[],partial:bool}
	 */
	private static function seo_matches( array $args, $filter ) {
		/**
		 * Filter how many posts the titles and descriptions filters check.
		 *
		 * @param int $limit Number of posts.
		 */
		$limit = max( 200, (int) apply_filters( 'nvaa_seo_list_limit', 5000 ) );
		$batch = 200;
		$ids   = array();
		$args  = array_merge(
			$args,
			array(
				'posts_per_page'         => $batch,
				'no_found_rows'          => true,
				'cache_results'          => false,
				'update_post_term_cache' => false,
			)
		);
		for ( $offset = 0; $offset < $limit; $offset += $batch ) {
			$args['offset'] = $offset;
			$query          = new WP_Query( $args );
			$batch_ids      = wp_list_pluck( $query->posts, 'ID' );
			if ( ! $batch_ids ) {
				return array(
					'ids'     => $ids,
					'partial' => false,
				);
			}
			update_meta_cache( 'post', $batch_ids );
			foreach ( $query->posts as $post ) {
				$checks = NVAA_SEO::checks( $post );
				$fails  = 'todo' === $filter ? in_array( false, $checks, true ) : empty( $checks[ $filter ] );
				if ( $fails && self::can_read( $post->ID ) ) {
					$ids[] = (int) $post->ID;
				}
			}
			if ( count( $batch_ids ) < $batch ) {
				return array(
					'ids'     => $ids,
					'partial' => false,
				);
			}
		}
		$args['offset']         = $limit;
		$args['posts_per_page'] = 1;
		$args['fields']         = 'ids';
		$more                   = new WP_Query( $args );
		return array(
			'ids'     => $ids,
			'partial' => ! empty( $more->posts ),
		);
	}

	/**
	 * Save a post's search and social fields.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function seo_save( WP_REST_Request $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post ) {
			return new WP_Error( 'nvaa_not_found', __( 'Post not found.', 'neatve-access-audit' ), array( 'status' => 404 ) );
		}
		if ( null !== $request['title'] ) {
			$title = sanitize_text_field( (string) $request['title'] );
			'' === $title ? delete_post_meta( $post->ID, NVAA_SEO::META_TITLE ) : update_post_meta( $post->ID, NVAA_SEO::META_TITLE, $title );
		}
		if ( null !== $request['description'] ) {
			$desc = sanitize_textarea_field( (string) $request['description'] );
			'' === $desc ? delete_post_meta( $post->ID, NVAA_SEO::META_DESCRIPTION ) : update_post_meta( $post->ID, NVAA_SEO::META_DESCRIPTION, $desc );
		}
		if ( null !== $request['noindex'] ) {
			$request['noindex'] ? update_post_meta( $post->ID, NVAA_SEO::META_NOINDEX, true ) : delete_post_meta( $post->ID, NVAA_SEO::META_NOINDEX );
		}
		return rest_ensure_response( NVAA_SEO::row( $post ) );
	}

	/**
	 * Save settings.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function update_settings( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		return rest_ensure_response(
			array(
				'settings' => NVAA_Settings::update( is_array( $params ) ? $params : array() ),
				'rules'    => NVAA_Rules::for_client(),
			)
		);
	}

	/**
	 * Restore default settings.
	 *
	 * @return WP_REST_Response
	 */
	public static function reset_settings() {
		return rest_ensure_response(
			array(
				'settings' => NVAA_Settings::reset(),
				'rules'    => NVAA_Rules::for_client(),
			)
		);
	}

	/**
	 * Import settings exported from another site.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function import_settings( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		if ( ! is_array( $params ) || ! isset( $params['plugin'], $params['settings'] ) || 'neatve-access-audit' !== $params['plugin'] || ! is_array( $params['settings'] ) ) {
			return new WP_Error( 'nvaa_bad_import', __( 'This file is not an Access Audit settings export.', 'neatve-access-audit' ), array( 'status' => 400 ) );
		}
		$settings = $params['settings'];
		unset( $settings['email_to'] );
		return rest_ensure_response(
			array(
				'settings' => NVAA_Settings::update( $settings ),
				'rules'    => NVAA_Rules::for_client(),
			)
		);
	}

	/**
	 * Export the report or the settings. The file content is returned in
	 * JSON so the browser can save it without a second request.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function export( WP_REST_Request $request ) {
		$date   = wp_date( 'Y-m-d' );
		$format = (string) $request['format'];

		if ( 'settings' === $format ) {
			if ( ! self::can_manage() ) {
				return new WP_Error( 'rest_forbidden', __( 'Sorry, you are not allowed to do that.', 'neatve-access-audit' ), array( 'status' => 403 ) );
			}
			return rest_ensure_response(
				array(
					'filename' => 'access-audit-settings-' . $date . '.json',
					'mime'     => 'application/json',
					'content'  => wp_json_encode( NVAA_Settings::export(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ),
				)
			);
		}

		if ( 'json' === $format ) {
			$rows = iterator_to_array( NVAA_Store::export_rows( true ), false );
			return rest_ensure_response(
				array(
					'filename' => 'access-audit-report-' . $date . '.json',
					'mime'     => 'application/json',
					'content'  => wp_json_encode(
						array(
							'site'    => home_url(),
							'date'    => $date,
							'summary' => NVAA_Store::summary( true ),
							'issues'  => $rows,
						),
						JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
					),
				)
			);
		}

		$out    = fopen( 'php://temp', 'r+' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fopen
		$header = array( 'post_id', 'title', 'url', 'type', 'severity', 'rule', 'wcag', 'problem', 'detail', 'snippet', 'ignored' );
		fputcsv( $out, $header );
		foreach ( NVAA_Store::export_rows( true ) as $row ) {
			// Neutralise spreadsheet formulas in user content.
			$row = array_map(
				static function ( $v ) {
					$v = (string) $v;
					return ( '' !== $v && in_array( $v[0], array( '=', '+', '-', '@' ), true ) ) ? "'" . $v : $v;
				},
				$row
			);
			fputcsv( $out, array_values( $row ) );
		}
		rewind( $out );
		$csv = stream_get_contents( $out );
		fclose( $out ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose

		return rest_ensure_response(
			array(
				'filename' => 'access-audit-report-' . $date . '.csv',
				'mime'     => 'text/csv',
				'content'  => "\xEF\xBB\xBF" . $csv,
			)
		);
	}

	/**
	 * Send the email report now.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public static function test_report() {
		$s  = NVAA_Settings::get();
		$to = '' !== $s['email_to'] ? $s['email_to'] : get_option( 'admin_email' );
		$ok = NVAA_Cron::send_report( $to, NVAA_Store::summary(), NVAA_History::latest() );
		if ( ! $ok ) {
			return new WP_Error( 'nvaa_mail_failed', __( 'WordPress could not send the email. Check that your site can send mail (an SMTP plugin often helps).', 'neatve-access-audit' ), array( 'status' => 500 ) );
		}
		return rest_ensure_response( array( 'sent' => $to ) );
	}

	/**
	 * Delete score history.
	 *
	 * @return WP_REST_Response
	 */
	public static function clear_history() {
		NVAA_History::clear();
		return rest_ensure_response( array( 'history' => array() ) );
	}

	/* -------------------------------------------------------------- */
	/* Statement                                                       */
	/* -------------------------------------------------------------- */

	/**
	 * Saved statement answers.
	 *
	 * @return WP_REST_Response
	 */
	public static function get_statement() {
		$data              = NVAA_Statement::get();
		$page              = $data['page_id'] ? get_post( $data['page_id'] ) : null;
		$live              = $page && 'trash' !== $page->post_status;
		$data['editLink']  = $live ? (string) get_edit_post_link( $page->ID, 'raw' ) : '';
		$data['viewLink']  = $live ? (string) get_permalink( $page ) : '';
		$data['pageState'] = $live ? $page->post_status : '';
		return rest_ensure_response( $data );
	}

	/**
	 * Generate the statement page.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function create_statement( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		$result = NVAA_Statement::generate( is_array( $params ) ? $params : array() );
		return is_wp_error( $result ) ? $result : rest_ensure_response( $result );
	}

	/**
	 * Preview the statement.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function preview_statement( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		$html   = NVAA_Statement::preview( is_array( $params ) ? $params : array() );
		return is_wp_error( $html ) ? $html : rest_ensure_response( array( 'html' => $html ) );
	}

	/* -------------------------------------------------------------- */
	/* Helpers                                                         */
	/* -------------------------------------------------------------- */

	/**
	 * Response with pagination headers.
	 *
	 * @param array $items Items.
	 * @param int   $total Total items.
	 * @param int   $pages Total pages.
	 * @return WP_REST_Response
	 */
	private static function paged( array $items, $total, $pages ) {
		$response = rest_ensure_response(
			array(
				'items' => $items,
				'total' => $total,
				'pages' => max( 1, $pages ),
			)
		);
		$response->header( 'X-WP-Total', (string) $total );
		$response->header( 'X-WP-TotalPages', (string) max( 1, $pages ) );
		return $response;
	}

	/**
	 * Ids of images the current user may not read, because they belong to
	 * a post that is not public. Keeps them out of the list and its total.
	 *
	 * @return int[]
	 */
	private static function unreadable_attachments() {
		global $wpdb;
		$public    = array_values( get_post_stati( array( 'public' => true ) ) );
		$status_in = implode( ',', array_fill( 0, count( $public ), '%s' ) );

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQLPlaceholders -- Placeholders are built above, one per value.
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT a.ID FROM {$wpdb->posts} a INNER JOIN {$wpdb->posts} p ON p.ID = a.post_parent WHERE a.post_type = 'attachment' AND a.post_mime_type LIKE 'image/%%' AND p.post_status NOT IN ($status_in)",
				$public
			)
		);
		// phpcs:enable

		$out = array();
		foreach ( array_chunk( array_map( 'intval', $ids ), 200 ) as $chunk ) {
			_prime_post_caches( $chunk, false, false );
			foreach ( $chunk as $id ) {
				if ( ! self::can_read( $id ) ) {
					$out[] = $id;
				}
			}
		}
		return $out;
	}

	/**
	 * Ids of posts whose content uses an image (by its wp-image-{id} class).
	 *
	 * @param int $attachment_id Attachment id.
	 * @return int[]
	 */
	private static function posts_using_image( $attachment_id ) {
		global $wpdb;
		$types = NVAA_Settings::post_types();
		if ( empty( $types ) ) {
			return array();
		}
		$type_in = implode( ',', array_fill( 0, count( $types ), '%s' ) );
		$like    = '%' . $wpdb->esc_like( 'wp-image-' . (int) $attachment_id ) . '%';

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT ID FROM {$wpdb->posts} WHERE post_type IN ($type_in) AND post_status NOT IN ('trash','auto-draft','inherit') AND post_content LIKE %s",
				array_merge( $types, array( $like ) )
			)
		);
		// phpcs:enable

		// The LIKE also matches wp-image-12 when looking for wp-image-1, so
		// confirm with an exact class match.
		$out = array();
		foreach ( $ids as $post_id ) {
			$content = (string) get_post_field( 'post_content', (int) $post_id );
			if ( preg_match( '/\bwp-image-' . (int) $attachment_id . '\b/', $content ) ) {
				$out[] = (int) $post_id;
			}
		}
		return $out;
	}

	/**
	 * Set alt text on <img class="wp-image-{id}"> tags that have none.
	 * Existing, non-empty alt texts are never overwritten.
	 *
	 * @param int    $post_id       Post id.
	 * @param int    $attachment_id Attachment id.
	 * @param string $alt           Alt text.
	 * @return bool Whether the post changed.
	 */
	private static function fill_alt_in_post( $post_id, $attachment_id, $alt ) {
		$content = (string) get_post_field( 'post_content', $post_id );
		if ( ! class_exists( 'WP_HTML_Tag_Processor' ) ) {
			return false;
		}

		$tags    = new WP_HTML_Tag_Processor( $content );
		$changed = false;
		while ( $tags->next_tag( 'img' ) ) {
			$class = (string) $tags->get_attribute( 'class' );
			if ( ! preg_match( '/\bwp-image-' . (int) $attachment_id . '\b/', $class ) ) {
				continue;
			}
			$current = $tags->get_attribute( 'alt' );
			if ( null === $current || true === $current || '' === trim( (string) $current ) ) {
				$tags->set_attribute( 'alt', $alt );
				$changed = true;
			}
		}

		if ( ! $changed ) {
			return false;
		}

		$result = wp_update_post(
			wp_slash(
				array(
					'ID'           => $post_id,
					'post_content' => $tags->get_updated_html(),
				)
			),
			true
		);
		return ! is_wp_error( $result ) && $result;
	}
}
