<?php
/**
 * Search and social: meta description, Open Graph, X cards, JSON-LD,
 * robots rules, sitemap tidy-up and verification tags.
 *
 * Everything here is off until "Search & social output" is switched on,
 * and it stands down by itself when a dedicated SEO plugin is active so
 * nothing is printed twice.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * SEO output and per-post fields.
 */
class NVAA_SEO {

	const META_TITLE       = '_nvaa_seo_title';
	const META_DESCRIPTION = '_nvaa_seo_description';
	const META_NOINDEX     = '_nvaa_seo_noindex';

	/**
	 * Register hooks.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'register_meta' ), 30 );
		// Hooks are always added; each one checks active() when it runs, so
		// nothing reads settings before post types and other plugins exist.
		add_filter( 'document_title_separator', array( __CLASS__, 'separator' ) );
		add_filter( 'pre_get_document_title', array( __CLASS__, 'custom_title' ), 20 );
		add_filter( 'document_title_parts', array( __CLASS__, 'title_parts' ) );
		add_filter( 'wp_robots', array( __CLASS__, 'robots' ) );
		add_action( 'wp_head', array( __CLASS__, 'head' ), 1 );
		add_filter( 'wp_sitemaps_add_provider', array( __CLASS__, 'sitemap_providers' ), 10, 2 );
		add_filter( 'wp_sitemaps_posts_query_args', array( __CLASS__, 'sitemap_posts' ) );
	}

	/**
	 * Default settings for this module (merged into NVAA_Settings).
	 *
	 * @return array
	 */
	public static function defaults() {
		return array(
			'seo_enabled'           => false,
			'seo_title_sep'         => '–',
			'seo_home_title'        => '',
			'seo_home_description'  => '',
			'seo_auto_description'  => true,
			'seo_open_graph'        => true,
			'seo_twitter_site'      => '',
			'seo_default_image'     => '',
			'seo_schema'            => true,
			'seo_org_type'          => 'Organization',
			'seo_org_name'          => '',
			'seo_org_logo'          => '',
			'seo_same_as'           => '',
			'seo_noindex_attach'    => true,
			'seo_noindex_author'    => false,
			'seo_noindex_date'      => true,
			'seo_noindex_tag'       => false,
			'seo_sitemap_users'     => true,
			'seo_verify_google'     => '',
			'seo_verify_bing'       => '',
			'seo_verify_yandex'     => '',
			'seo_verify_pinterest'  => '',
		);
	}

	/**
	 * Separators offered in the settings.
	 *
	 * @return string[]
	 */
	public static function separators() {
		return array( '–', '—', '-', '|', '·', '•', '/', '»' );
	}

	/**
	 * Validate the module's part of a settings update.
	 *
	 * @param array $input   Raw input.
	 * @param array $current Current settings, changed in place.
	 */
	public static function sanitize( array $input, array &$current ) {
		foreach ( array( 'seo_enabled', 'seo_auto_description', 'seo_open_graph', 'seo_schema', 'seo_noindex_attach', 'seo_noindex_author', 'seo_noindex_date', 'seo_noindex_tag', 'seo_sitemap_users' ) as $flag ) {
			if ( isset( $input[ $flag ] ) ) {
				$current[ $flag ] = (bool) $input[ $flag ];
			}
		}
		if ( isset( $input['seo_title_sep'] ) && in_array( $input['seo_title_sep'], self::separators(), true ) ) {
			$current['seo_title_sep'] = $input['seo_title_sep'];
		}
		foreach ( array( 'seo_home_title', 'seo_org_name' ) as $key ) {
			if ( isset( $input[ $key ] ) ) {
				$current[ $key ] = sanitize_text_field( (string) $input[ $key ] );
			}
		}
		if ( isset( $input['seo_home_description'] ) ) {
			$current['seo_home_description'] = sanitize_textarea_field( (string) $input['seo_home_description'] );
		}
		foreach ( array( 'seo_default_image', 'seo_org_logo' ) as $key ) {
			if ( isset( $input[ $key ] ) ) {
				$current[ $key ] = esc_url_raw( trim( (string) $input[ $key ] ) );
			}
		}
		if ( isset( $input['seo_org_type'] ) && in_array( $input['seo_org_type'], array( 'Organization', 'Person' ), true ) ) {
			$current['seo_org_type'] = $input['seo_org_type'];
		}
		if ( isset( $input['seo_twitter_site'] ) ) {
			$handle                      = ltrim( trim( (string) $input['seo_twitter_site'] ), '@' );
			$current['seo_twitter_site'] = preg_match( '/^[A-Za-z0-9_]{1,15}$/', $handle ) ? '@' . $handle : '';
		}
		if ( isset( $input['seo_same_as'] ) ) {
			$urls                   = array_filter( array_map( 'esc_url_raw', array_map( 'trim', preg_split( '/[\r\n]+/', (string) $input['seo_same_as'] ) ) ) );
			$current['seo_same_as'] = implode( "\n", $urls );
		}
		foreach ( array( 'seo_verify_google', 'seo_verify_bing', 'seo_verify_yandex', 'seo_verify_pinterest' ) as $key ) {
			if ( isset( $input[ $key ] ) ) {
				$current[ $key ] = self::verification_token( (string) $input[ $key ] );
			}
		}
	}

	/**
	 * Accept either the bare token or the whole meta tag people copy from
	 * the search console.
	 *
	 * @param string $raw Raw value.
	 * @return string
	 */
	public static function verification_token( $raw ) {
		$raw = trim( $raw );
		if ( preg_match( '/content\s*=\s*["\']([^"\']+)["\']/i', $raw, $m ) ) {
			$raw = $m[1];
		}
		return preg_replace( '/[^A-Za-z0-9_\-=.:]/', '', $raw );
	}

	/**
	 * The name of a dedicated SEO plugin that is active, if any.
	 *
	 * @return string Empty when none.
	 */
	public static function conflict() {
		$known = array(
			'Yoast SEO'            => defined( 'WPSEO_VERSION' ),
			'Rank Math'            => class_exists( 'RankMath' ) || defined( 'RANK_MATH_VERSION' ),
			'All in One SEO'       => defined( 'AIOSEO_VERSION' ),
			'SEOPress'             => defined( 'SEOPRESS_VERSION' ),
			'The SEO Framework'    => defined( 'THE_SEO_FRAMEWORK_VERSION' ),
			'Slim SEO'             => defined( 'SLIM_SEO_VER' ),
			'Squirrly SEO'         => defined( 'SQ_VERSION' ),
		);
		foreach ( $known as $name => $on ) {
			if ( $on ) {
				return $name;
			}
		}
		return '';
	}

	/**
	 * Whether the module prints anything on this request.
	 *
	 * @return bool
	 */
	public static function active() {
		$on = NVAA_Settings::get()['seo_enabled'] && '' === self::conflict();
		/**
		 * Filter whether Search & social output runs.
		 *
		 * @param bool $on Whether it runs.
		 */
		return (bool) apply_filters( 'nvaa_seo_output', $on );
	}

	/**
	 * Whether output runs on this front-end request.
	 *
	 * @return bool
	 */
	private static function on() {
		return ! is_admin() && self::active();
	}

	/**
	 * Per-post fields, editable in the block editor and the admin.
	 */
	public static function register_meta() {
		$auth = static function ( $allowed, $meta_key, $post_id ) {
			return current_user_can( 'edit_post', $post_id );
		};
		foreach ( NVAA_Settings::post_types() as $type ) {
			register_post_meta(
				$type,
				self::META_TITLE,
				array(
					'type'              => 'string',
					'single'            => true,
					'show_in_rest'      => true,
					'sanitize_callback' => 'sanitize_text_field',
					'auth_callback'     => $auth,
				)
			);
			register_post_meta(
				$type,
				self::META_DESCRIPTION,
				array(
					'type'              => 'string',
					'single'            => true,
					'show_in_rest'      => true,
					'sanitize_callback' => 'sanitize_textarea_field',
					'auth_callback'     => $auth,
				)
			);
			register_post_meta(
				$type,
				self::META_NOINDEX,
				array(
					'type'          => 'boolean',
					'single'        => true,
					'default'       => false,
					'show_in_rest'  => true,
					'auth_callback' => $auth,
				)
			);
		}
	}

	/* ------------------------------------------------------------------ */
	/* Building blocks                                                     */
	/* ------------------------------------------------------------------ */

	/**
	 * Whether a post has a password. Checked instead of
	 * post_password_required() so that page caches filled by a visitor who
	 * knows the password cannot expose the text to others.
	 *
	 * @param mixed $post Post.
	 * @return bool
	 */
	public static function is_protected( $post ) {
		return $post instanceof WP_Post && '' !== (string) $post->post_password;
	}

	/**
	 * Shorten text to a length at a word boundary.
	 *
	 * @param string $text Text.
	 * @param int    $max  Max characters.
	 * @return string
	 */
	public static function trim_text( $text, $max = 155 ) {
		$text = trim( preg_replace( '/\s+/u', ' ', wp_strip_all_tags( strip_shortcodes( (string) $text ) ) ) );
		if ( mb_strlen( $text ) <= $max ) {
			return $text;
		}
		$cut   = mb_substr( $text, 0, $max );
		$space = mb_strrpos( $cut, ' ' );
		if ( false !== $space && $space > $max * 0.6 ) {
			$cut = mb_substr( $cut, 0, $space );
		}
		return rtrim( $cut, " ,;:.-–—" ) . '…';
	}

	/**
	 * Description for a post: the custom one, else the excerpt, else the
	 * opening of the content. Nothing is generated for password-protected
	 * posts, because the result is public.
	 *
	 * @param WP_Post|int $post Post.
	 * @param bool        $auto Fall back to generated text.
	 * @return string
	 */
	public static function post_description( $post, $auto = true ) {
		$post = get_post( $post );
		if ( ! $post ) {
			return '';
		}
		$custom = trim( (string) get_post_meta( $post->ID, self::META_DESCRIPTION, true ) );
		if ( '' !== $custom || ! $auto || self::is_protected( $post ) ) {
			return $custom;
		}
		if ( has_excerpt( $post ) ) {
			return self::trim_text( $post->post_excerpt );
		}
		$content = excerpt_remove_blocks( $post->post_content );
		return self::trim_text( $content );
	}

	/**
	 * Description for the current request.
	 *
	 * @return string
	 */
	public static function description() {
		$s    = NVAA_Settings::get();
		$auto = (bool) $s['seo_auto_description'];
		if ( is_front_page() || ( is_home() && ! get_option( 'page_for_posts' ) ) ) {
			if ( '' !== $s['seo_home_description'] ) {
				return $s['seo_home_description'];
			}
			if ( is_singular() ) {
				$d = self::post_description( get_queried_object(), $auto );
				if ( '' !== $d ) {
					return $d;
				}
			}
			return $auto ? (string) get_bloginfo( 'description' ) : '';
		}
		if ( is_singular() || is_home() ) {
			$obj = get_queried_object();
			return $obj instanceof WP_Post ? self::post_description( $obj, $auto ) : '';
		}
		if ( ! $auto ) {
			return '';
		}
		if ( is_category() || is_tag() || is_tax() ) {
			return self::trim_text( term_description() );
		}
		if ( is_author() ) {
			return self::trim_text( get_the_author_meta( 'description', (int) get_query_var( 'author' ) ) );
		}
		if ( is_post_type_archive() ) {
			$obj = get_queried_object();
			return $obj && ! empty( $obj->description ) ? self::trim_text( $obj->description ) : '';
		}
		return '';
	}

	/**
	 * Share image for the current request.
	 *
	 * @return array{url:string,width:int,height:int,alt:string}|null
	 */
	public static function image() {
		$id = 0;
		if ( is_singular() && ! self::is_protected( get_queried_object() ) ) {
			$id = (int) get_post_thumbnail_id( get_queried_object_id() );
			if ( ! $id ) {
				$post = get_queried_object();
				if ( $post instanceof WP_Post && preg_match( '/wp-image-(\d+)/', $post->post_content, $m ) ) {
					$id = (int) $m[1];
				}
			}
		}
		if ( $id ) {
			$src = wp_get_attachment_image_src( $id, 'large' );
			if ( $src ) {
				return array(
					'url'    => $src[0],
					'width'  => (int) $src[1],
					'height' => (int) $src[2],
					'alt'    => (string) get_post_meta( $id, '_wp_attachment_image_alt', true ),
				);
			}
		}
		$fallback = NVAA_Settings::get()['seo_default_image'];
		if ( ! $fallback && has_site_icon() ) {
			$fallback = get_site_icon_url( 512 );
		}
		return $fallback ? array(
			'url'    => $fallback,
			'width'  => 0,
			'height' => 0,
			'alt'    => '',
		) : null;
	}

	/**
	 * Canonical URL of the current request.
	 *
	 * @return string
	 */
	public static function current_url() {
		if ( is_singular() ) {
			$url = wp_get_canonical_url( get_queried_object_id() );
			return $url ? $url : get_permalink( get_queried_object_id() );
		}
		if ( is_front_page() ) {
			return home_url( '/' );
		}
		if ( is_home() && get_option( 'page_for_posts' ) ) {
			return get_permalink( (int) get_option( 'page_for_posts' ) );
		}
		if ( is_category() || is_tag() || is_tax() ) {
			$link = get_term_link( get_queried_object() );
			return is_wp_error( $link ) ? '' : $link;
		}
		if ( is_author() ) {
			return get_author_posts_url( (int) get_query_var( 'author' ) );
		}
		if ( is_post_type_archive() ) {
			$link = get_post_type_archive_link( (string) get_query_var( 'post_type' ) );
			return $link ? $link : '';
		}
		return '';
	}

	/* ------------------------------------------------------------------ */
	/* Filters                                                             */
	/* ------------------------------------------------------------------ */

	/**
	 * Title separator.
	 *
	 * @param string $sep Separator.
	 * @return string
	 */
	public static function separator( $sep ) {
		if ( ! self::on() ) {
			return $sep;
		}
		$chosen = NVAA_Settings::get()['seo_title_sep'];
		return $chosen ? $chosen : $sep;
	}

	/**
	 * A post's own SEO title replaces the whole title.
	 *
	 * @param string $title Title so far.
	 * @return string
	 */
	public static function custom_title( $title ) {
		if ( self::on() && is_singular() ) {
			$custom = trim( (string) get_post_meta( get_queried_object_id(), self::META_TITLE, true ) );
			if ( '' !== $custom ) {
				// WordPress prints this value without escaping it.
				return esc_html( $custom );
			}
		}
		return $title;
	}

	/**
	 * Home page title.
	 *
	 * @param array $parts Title parts.
	 * @return array
	 */
	public static function title_parts( $parts ) {
		$home = NVAA_Settings::get()['seo_home_title'];
		if ( self::on() && '' !== $home && is_front_page() ) {
			return array( 'title' => $home );
		}
		return $parts;
	}

	/**
	 * Robots directives.
	 *
	 * @param array $robots Directives.
	 * @return array
	 */
	public static function robots( $robots ) {
		if ( ! self::on() ) {
			return $robots;
		}
		$s       = NVAA_Settings::get();
		$noindex = false;
		if ( is_singular() && get_post_meta( get_queried_object_id(), self::META_NOINDEX, true ) ) {
			$noindex = true;
		} elseif ( is_attachment() && $s['seo_noindex_attach'] ) {
			$noindex = true;
		} elseif ( is_author() && $s['seo_noindex_author'] ) {
			$noindex = true;
		} elseif ( is_date() && $s['seo_noindex_date'] ) {
			$noindex = true;
		} elseif ( is_tag() && $s['seo_noindex_tag'] ) {
			$noindex = true;
		}
		if ( $noindex ) {
			$robots['noindex'] = true;
			$robots['follow']  = true;
			unset( $robots['max-image-preview'] );
		} elseif ( ! isset( $robots['noindex'] ) ) {
			$robots['max-image-preview'] = 'large';
			$robots['max-snippet']       = '-1';
		}
		return $robots;
	}

	/**
	 * Remove the users sitemap when switched off.
	 *
	 * @param WP_Sitemaps_Provider $provider Provider.
	 * @param string               $name     Name.
	 * @return WP_Sitemaps_Provider|false
	 */
	public static function sitemap_providers( $provider, $name ) {
		if ( 'users' === $name && self::active() && ( ! NVAA_Settings::get()['seo_sitemap_users'] || NVAA_Settings::get()['seo_noindex_author'] ) ) {
			return false;
		}
		return $provider;
	}

	/**
	 * Keep posts marked "hide from search" out of the sitemap.
	 *
	 * @param array $args Query args.
	 * @return array
	 */
	public static function sitemap_posts( $args ) {
		if ( ! self::active() ) {
			return $args;
		}
		$args['meta_query']   = isset( $args['meta_query'] ) ? (array) $args['meta_query'] : array(); // phpcs:ignore WordPress.DB.SlowDBQuery
		$args['meta_query'][] = array(
			'relation' => 'OR',
			array(
				'key'     => self::META_NOINDEX,
				'compare' => 'NOT EXISTS',
			),
			array(
				'key'     => self::META_NOINDEX,
				'value'   => '1',
				'compare' => '!=',
			),
		);
		return $args;
	}

	/* ------------------------------------------------------------------ */
	/* Head output                                                         */
	/* ------------------------------------------------------------------ */

	/**
	 * Print the tags.
	 */
	public static function head() {
		if ( ! self::on() ) {
			return;
		}
		$s = NVAA_Settings::get();
		echo "\n<!-- Neatve Access Audit: search & social -->\n";

		$desc = self::description();
		if ( '' !== $desc ) {
			printf( '<meta name="description" content="%s" />' . "\n", esc_attr( $desc ) );
		}

		$verify = array(
			'google-site-verification' => $s['seo_verify_google'],
			'msvalidate.01'            => $s['seo_verify_bing'],
			'yandex-verification'      => $s['seo_verify_yandex'],
			'p:domain_verify'          => $s['seo_verify_pinterest'],
		);
		if ( is_front_page() ) {
			foreach ( $verify as $name => $value ) {
				if ( $value ) {
					printf( '<meta name="%s" content="%s" />' . "\n", esc_attr( $name ), esc_attr( $value ) );
				}
			}
		}

		if ( $s['seo_open_graph'] ) {
			self::social( $desc );
		}
		if ( $s['seo_schema'] ) {
			self::schema( $desc );
		}
		echo "<!-- / Neatve Access Audit -->\n\n";
	}

	/**
	 * Open Graph and X card tags.
	 *
	 * @param string $desc Description.
	 */
	private static function social( $desc ) {
		$s     = NVAA_Settings::get();
		$url   = self::current_url();
		$image = self::image();
		$title = is_singular() ? self::custom_title( single_post_title( '', false ) ) : wp_get_document_title();
		if ( is_front_page() ) {
			$title = '' !== $s['seo_home_title'] ? $s['seo_home_title'] : get_bloginfo( 'name' );
		}

		$tags = array(
			'og:locale'    => str_replace( '-', '_', get_bloginfo( 'language' ) ),
			'og:site_name' => get_bloginfo( 'name' ),
			'og:type'      => is_singular( 'post' ) ? 'article' : 'website',
			'og:title'     => wp_strip_all_tags( html_entity_decode( $title, ENT_QUOTES, 'UTF-8' ) ),
			'og:description' => $desc,
			'og:url'       => $url,
		);
		if ( $image ) {
			$tags['og:image'] = $image['url'];
			if ( $image['width'] ) {
				$tags['og:image:width']  = (string) $image['width'];
				$tags['og:image:height'] = (string) $image['height'];
			}
			if ( $image['alt'] ) {
				$tags['og:image:alt'] = $image['alt'];
			}
		}
		if ( is_singular( 'post' ) ) {
			$post                            = get_queried_object();
			$tags['article:published_time'] = get_post_time( 'c', true, $post );
			$tags['article:modified_time']  = get_post_modified_time( 'c', true, $post );
		}
		foreach ( $tags as $prop => $value ) {
			if ( '' !== (string) $value ) {
				printf( '<meta property="%s" content="%s" />' . "\n", esc_attr( $prop ), esc_attr( $value ) );
			}
		}

		$x = array(
			'twitter:card' => $image ? 'summary_large_image' : 'summary',
			'twitter:site' => $s['seo_twitter_site'],
		);
		foreach ( $x as $name => $value ) {
			if ( $value ) {
				printf( '<meta name="%s" content="%s" />' . "\n", esc_attr( $name ), esc_attr( $value ) );
			}
		}
	}

	/**
	 * JSON-LD graph: site, publisher, page, article and breadcrumbs.
	 *
	 * @param string $desc Description.
	 */
	private static function schema( $desc ) {
		$s     = NVAA_Settings::get();
		$home  = home_url( '/' );
		$graph = array();

		$publisher = array(
			'@type' => $s['seo_org_type'],
			'@id'   => $home . '#publisher',
			'name'  => '' !== $s['seo_org_name'] ? $s['seo_org_name'] : get_bloginfo( 'name' ),
			'url'   => $home,
		);
		$logo = $s['seo_org_logo'];
		if ( ! $logo && has_custom_logo() ) {
			$src  = wp_get_attachment_image_src( (int) get_theme_mod( 'custom_logo' ), 'full' );
			$logo = $src ? $src[0] : '';
		}
		if ( $logo ) {
			$publisher[ 'Person' === $s['seo_org_type'] ? 'image' : 'logo' ] = $logo;
		}
		$same = array_values( array_filter( preg_split( '/[\r\n]+/', (string) $s['seo_same_as'] ) ) );
		if ( $same ) {
			$publisher['sameAs'] = $same;
		}
		$graph[] = $publisher;

		$graph[] = array(
			'@type'           => 'WebSite',
			'@id'             => $home . '#website',
			'url'             => $home,
			'name'            => get_bloginfo( 'name' ),
			'description'     => get_bloginfo( 'description' ),
			'inLanguage'      => get_bloginfo( 'language' ),
			'publisher'       => array( '@id' => $home . '#publisher' ),
			'potentialAction' => array(
				'@type'       => 'SearchAction',
				'target'      => array(
					'@type'       => 'EntryPoint',
					'urlTemplate' => home_url( '/?s={search_term_string}' ),
				),
				'query-input' => 'required name=search_term_string',
			),
		);

		$url = self::current_url();
		if ( is_singular() && $url ) {
			$post  = get_queried_object();
			$image = self::image();
			$page  = array(
				'@type'         => 'WebPage',
				'@id'           => $url . '#webpage',
				'url'           => $url,
				'name'          => wp_strip_all_tags( wp_get_document_title() ),
				'isPartOf'      => array( '@id' => $home . '#website' ),
				'inLanguage'    => get_bloginfo( 'language' ),
				'datePublished' => get_post_time( 'c', true, $post ),
				'dateModified'  => get_post_modified_time( 'c', true, $post ),
				'breadcrumb'    => array( '@id' => $url . '#breadcrumb' ),
			);
			if ( $desc ) {
				$page['description'] = $desc;
			}
			$graph[] = $page;

			if ( is_singular( 'post' ) ) {
				$article = array(
					'@type'            => 'BlogPosting',
					'@id'              => $url . '#article',
					'headline'         => self::trim_text( get_the_title( $post ), 110 ),
					'mainEntityOfPage' => array( '@id' => $url . '#webpage' ),
					'datePublished'    => get_post_time( 'c', true, $post ),
					'dateModified'     => get_post_modified_time( 'c', true, $post ),
					'author'           => array(
						'@type' => 'Person',
						'name'  => get_the_author_meta( 'display_name', (int) $post->post_author ),
						'url'   => get_author_posts_url( (int) $post->post_author ),
					),
					'publisher'        => array( '@id' => $home . '#publisher' ),
					'inLanguage'       => get_bloginfo( 'language' ),
				);
				if ( ! self::is_protected( $post ) ) {
					$article['wordCount'] = str_word_count( wp_strip_all_tags( $post->post_content ) );
				}
				if ( $image ) {
					$article['image'] = $image['url'];
				}
				$cats = get_the_category( $post->ID );
				if ( $cats ) {
					$article['articleSection'] = $cats[0]->name;
				}
				$graph[] = $article;
			}

			$graph[] = self::breadcrumbs( $post, $url );
		}

		/**
		 * Filter the JSON-LD graph before it is printed.
		 *
		 * @param array $graph Graph nodes.
		 */
		$graph = (array) apply_filters( 'nvaa_seo_schema', $graph );
		if ( ! $graph ) {
			return;
		}
		$json = wp_json_encode(
			array(
				'@context' => 'https://schema.org',
				'@graph'   => array_values( $graph ),
			),
			JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG
		);
		if ( $json ) {
			wp_print_inline_script_tag( $json, array( 'type' => 'application/ld+json' ) );
		}
	}

	/**
	 * BreadcrumbList for a post: home, parents or first category, the post.
	 *
	 * @param WP_Post $post Post.
	 * @param string  $url  Its URL.
	 * @return array
	 */
	private static function breadcrumbs( $post, $url ) {
		$trail = array(
			array( __( 'Home', 'neatve-access-audit' ), home_url( '/' ) ),
		);
		if ( is_post_type_hierarchical( $post->post_type ) ) {
			foreach ( array_reverse( get_post_ancestors( $post ) ) as $parent ) {
				$trail[] = array( get_the_title( $parent ), get_permalink( $parent ) );
			}
		} elseif ( 'post' === $post->post_type ) {
			$cats = get_the_category( $post->ID );
			if ( $cats ) {
				$link = get_category_link( $cats[0] );
				if ( $link ) {
					$trail[] = array( $cats[0]->name, $link );
				}
			}
		}
		$trail[] = array( get_the_title( $post ), $url );

		$items = array();
		foreach ( $trail as $i => $crumb ) {
			$items[] = array(
				'@type'    => 'ListItem',
				'position' => $i + 1,
				'name'     => wp_strip_all_tags( $crumb[0] ),
				'item'     => $crumb[1],
			);
		}
		return array(
			'@type'           => 'BreadcrumbList',
			'@id'             => $url . '#breadcrumb',
			'itemListElement' => $items,
		);
	}

	/* ------------------------------------------------------------------ */
	/* Admin data                                                          */
	/* ------------------------------------------------------------------ */

	/**
	 * Pass or fail for each part of a post's search appearance.
	 *
	 * @param WP_Post $post Post.
	 * @return array<string,bool>
	 */
	public static function checks( WP_Post $post ) {
		$title = (string) get_post_meta( $post->ID, self::META_TITLE, true );
		$shown = '' !== $title ? $title : self::default_title( $post );
		$used  = self::post_description( $post, true );
		return array(
			'title'       => mb_strlen( $shown ) >= 15 && mb_strlen( $shown ) <= 60,
			'description' => mb_strlen( $used ) >= 50 && mb_strlen( $used ) <= 160,
			'image'       => (bool) get_post_thumbnail_id( $post ),
			'indexed'     => ! get_post_meta( $post->ID, self::META_NOINDEX, true ),
		);
	}

	/**
	 * Title WordPress prints when a post has no search title of its own.
	 *
	 * @param WP_Post $post Post.
	 * @return string
	 */
	private static function default_title( WP_Post $post ) {
		return html_entity_decode( get_the_title( $post ) . ' ' . NVAA_Settings::get()['seo_title_sep'] . ' ' . get_bloginfo( 'name' ), ENT_QUOTES, 'UTF-8' );
	}

	/**
	 * One row of the content table.
	 *
	 * @param WP_Post $post Post.
	 * @return array
	 */
	public static function row( WP_Post $post ) {
		$title  = (string) get_post_meta( $post->ID, self::META_TITLE, true );
		$desc   = (string) get_post_meta( $post->ID, self::META_DESCRIPTION, true );
		$auto   = self::post_description( $post, true );
		$thumb  = (int) get_post_thumbnail_id( $post->ID );
		$image  = $thumb ? wp_get_attachment_image_url( $thumb, 'medium' ) : '';
		$name   = get_the_title( $post );
		$shown  = '' !== $title ? $title : self::default_title( $post );
		$checks = self::checks( $post );
		return array(
			'id'          => $post->ID,
			'name'        => html_entity_decode( $name, ENT_QUOTES, 'UTF-8' ),
			'type'        => $post->post_type,
			'status'      => $post->post_status,
			'link'        => get_permalink( $post ),
			'edit'        => get_edit_post_link( $post->ID, 'raw' ),
			'title'       => $title,
			'titleShown'  => $shown,
			'description' => $desc,
			'auto'        => $auto,
			'image'       => $image ? $image : '',
			'noindex'     => ! $checks['indexed'],
			'checks'      => $checks,
			'score'       => (int) round( 100 * count( array_filter( $checks ) ) / count( $checks ) ),
		);
	}

	/**
	 * Settings-screen context.
	 *
	 * @return array
	 */
	public static function admin_context() {
		$front = (int) get_option( 'page_on_front' );
		$front = $front && NVAA_Store::can_read( $front ) ? $front : 0;
		return array(
			'conflict'   => self::conflict(),
			'active'     => self::active(),
			'siteName'   => html_entity_decode( get_bloginfo( 'name' ), ENT_QUOTES, 'UTF-8' ),
			'tagline'    => html_entity_decode( get_bloginfo( 'description' ), ENT_QUOTES, 'UTF-8' ),
			'homeAuto'   => $front ? self::post_description( $front ) : html_entity_decode( get_bloginfo( 'description' ), ENT_QUOTES, 'UTF-8' ),
			'siteIcon'   => has_site_icon() ? get_site_icon_url( 64 ) : '',
			'separators' => self::separators(),
			'public'     => (bool) get_option( 'blog_public' ),
			'sitemap'    => function_exists( 'get_sitemap_url' ) ? (string) get_sitemap_url( 'index' ) : '',
			'robotsTxt'  => home_url( '/robots.txt' ),
			'readingUrl' => admin_url( 'options-reading.php' ),
		);
	}
}
