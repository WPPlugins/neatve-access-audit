<?php
/**
 * Accessibility statement page generator.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Builds a draft "Accessibility Statement" page from a few answers.
 */
class NVAA_Statement {

	const OPTION = 'nvaa_statement';

	/**
	 * Saved answers merged with defaults.
	 *
	 * @return array
	 */
	public static function get() {
		$saved = get_option( self::OPTION, array() );
		return wp_parse_args(
			is_array( $saved ) ? $saved : array(),
			array(
				'organization' => get_bloginfo( 'name' ),
				'email'        => self::default_email(),
				'phone'        => '',
				'status'       => 'partial',
				'known_issues' => '',
				'response'     => '5',
				'standard'     => '2.2-AA',
				'assessment'   => 'self',
				'measures'     => '',
				'compatible'   => '',
				'page_title'   => __( 'Accessibility Statement', 'neatve-access-audit' ),
				'page_id'      => 0,
			)
		);
	}

	/**
	 * Suggested contact email. The site admin email is only offered to
	 * users who can manage options (and so can see it in Settings);
	 * everyone else gets their own address.
	 *
	 * @return string
	 */
	private static function default_email() {
		if ( current_user_can( 'manage_options' ) ) {
			return (string) get_option( 'admin_email' );
		}
		$user = wp_get_current_user();
		return $user->exists() ? (string) $user->user_email : '';
	}

	/**
	 * Create or update the statement page as a draft.
	 *
	 * @param array $input Answers.
	 * @return array{page_id:int,edit_link:string,view_link:string}|WP_Error
	 */
	public static function generate( array $input ) {
		$data = self::sanitize( $input );
		if ( is_wp_error( $data ) ) {
			return $data;
		}

		$existing = self::get();
		$page_id  = (int) $existing['page_id'];
		$page     = $page_id ? get_post( $page_id ) : null;

		$postarr = array(
			'post_title'   => $data['page_title'],
			'post_content' => self::content( $data ),
			'post_type'    => 'page',
		);

		if ( $page && 'page' === $page->post_type && 'trash' !== $page->post_status ) {
			if ( ! current_user_can( 'edit_post', $page->ID ) ) {
				return new WP_Error( 'nvaa_forbidden', __( 'You cannot edit the existing statement page.', 'neatve-access-audit' ), array( 'status' => 403 ) );
			}
			$postarr['ID'] = $page->ID;
			$result        = wp_update_post( wp_slash( $postarr ), true );
		} else {
			$postarr['post_status'] = 'draft';
			$result                 = wp_insert_post( wp_slash( $postarr ), true );
		}

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$data['page_id'] = (int) $result;
		update_option( self::OPTION, $data, false );

		return array(
			'page_id'   => (int) $result,
			'edit_link' => (string) get_edit_post_link( $result, 'raw' ),
			'view_link' => (string) get_permalink( $result ),
			'status'    => get_post_status( $result ),
		);
	}

	/**
	 * Rendered HTML of the statement for a live preview. Nothing is saved.
	 *
	 * @param array $input Answers.
	 * @return string|WP_Error
	 */
	public static function preview( array $input ) {
		$data = self::sanitize( $input, false );
		if ( is_wp_error( $data ) ) {
			return $data;
		}
		return '<h1>' . esc_html( $data['page_title'] ) . '</h1>' . do_blocks( self::content( $data ) );
	}

	/**
	 * Validate answers.
	 *
	 * @param array $input  Raw answers.
	 * @param bool  $strict Require organization and email.
	 * @return array|WP_Error
	 */
	private static function sanitize( array $input, $strict = true ) {
		$data = array(
			'organization' => sanitize_text_field( isset( $input['organization'] ) ? $input['organization'] : '' ),
			'email'        => sanitize_email( isset( $input['email'] ) ? $input['email'] : '' ),
			'phone'        => sanitize_text_field( isset( $input['phone'] ) ? $input['phone'] : '' ),
			'status'       => in_array( isset( $input['status'] ) ? $input['status'] : '', array( 'full', 'partial', 'non' ), true ) ? $input['status'] : 'partial',
			'known_issues' => sanitize_textarea_field( isset( $input['known_issues'] ) ? $input['known_issues'] : '' ),
			'response'     => (string) max( 1, min( 60, absint( isset( $input['response'] ) ? $input['response'] : 5 ) ) ),
			'standard'     => in_array( isset( $input['standard'] ) ? $input['standard'] : '', array( '2.1-AA', '2.2-AA', '2.2-AAA' ), true ) ? $input['standard'] : '2.2-AA',
			'assessment'   => in_array( isset( $input['assessment'] ) ? $input['assessment'] : '', array( 'self', 'external', 'both' ), true ) ? $input['assessment'] : 'self',
			'measures'     => sanitize_textarea_field( isset( $input['measures'] ) ? $input['measures'] : '' ),
			'compatible'   => sanitize_textarea_field( isset( $input['compatible'] ) ? $input['compatible'] : '' ),
			'page_title'   => sanitize_text_field( isset( $input['page_title'] ) && '' !== trim( (string) $input['page_title'] ) ? $input['page_title'] : __( 'Accessibility Statement', 'neatve-access-audit' ) ),
		);

		if ( ! $strict ) {
			if ( '' === $data['organization'] ) {
				$data['organization'] = get_bloginfo( 'name' );
			}
			return $data;
		}

		if ( '' === $data['organization'] ) {
			return new WP_Error( 'nvaa_missing_org', __( 'Please enter the name of your organization.', 'neatve-access-audit' ), array( 'status' => 400 ) );
		}
		if ( '' === $data['email'] || ! is_email( $data['email'] ) ) {
			return new WP_Error( 'nvaa_missing_email', __( 'Please enter a valid contact email address.', 'neatve-access-audit' ), array( 'status' => 400 ) );
		}
		return $data;
	}

	/**
	 * Block markup for the statement.
	 *
	 * @param array $d Sanitized answers.
	 * @return string
	 */
	public static function content( array $d ) {
		$org  = esc_html( $d['organization'] );
		$site = esc_html( wp_parse_url( home_url(), PHP_URL_HOST ) );
		$date = esc_html( wp_date( get_option( 'date_format' ) ) );

		switch ( $d['status'] ) {
			case 'full':
				$status = __( 'fully conforms', 'neatve-access-audit' );
				$detail = __( 'Fully conforms means that the content fully conforms to the standard without any exceptions.', 'neatve-access-audit' );
				break;
			case 'non':
				$status = __( 'does not yet conform', 'neatve-access-audit' );
				$detail = __( 'Non-conformance means that significant parts of the content do not yet meet the standard. We are working to fix this.', 'neatve-access-audit' );
				break;
			default:
				$status = __( 'partially conforms', 'neatve-access-audit' );
				$detail = __( 'Partially conforms means that some parts of the content do not fully conform to the standard.', 'neatve-access-audit' );
		}

		$blocks = array();

		$blocks[] = self::p(
			/* translators: 1: organization name, 2: website host. */
			sprintf( __( '%1$s is committed to making %2$s accessible to everyone, including people with disabilities. We continually improve the user experience and apply the relevant accessibility standards.', 'neatve-access-audit' ), $org, $site )
		);

		$standard = isset( $d['standard'] ) ? $d['standard'] : '2.2-AA';
		list( $version, $level ) = explode( '-', $standard );

		$blocks[] = self::h( __( 'Conformance status', 'neatve-access-audit' ) );
		$blocks[] = self::p(
			/* translators: 1: website host, 2: conformance phrase such as "partially conforms", 3: WCAG version, 4: level. */
			sprintf( __( 'The Web Content Accessibility Guidelines (WCAG) define requirements for designers and developers to improve accessibility. %1$s %2$s with WCAG %3$s level %4$s.', 'neatve-access-audit' ), $site, esc_html( $status ), esc_html( $version ), esc_html( $level ) ) . ' ' . esc_html( $detail )
		);

		if ( ! empty( $d['measures'] ) ) {
			$blocks[] = self::h( __( 'Measures to support accessibility', 'neatve-access-audit' ) );
			$blocks[] = self::p( /* translators: %s: organization name. */ sprintf( __( '%s takes the following measures to ensure accessibility:', 'neatve-access-audit' ), $org ) );
			$blocks[] = self::list_block( $d['measures'] );
		}

		if ( ! empty( $d['compatible'] ) ) {
			$blocks[] = self::h( __( 'Compatibility with browsers and assistive technology', 'neatve-access-audit' ) );
			$blocks[] = self::p( __( 'This website is designed to be compatible with:', 'neatve-access-audit' ) );
			$blocks[] = self::list_block( $d['compatible'] );
		}

		if ( '' !== $d['known_issues'] ) {
			$blocks[] = self::h( __( 'Known limitations', 'neatve-access-audit' ) );
			$blocks[] = self::p( __( 'Despite our efforts, some content may not yet be fully accessible. These are the limitations we know about:', 'neatve-access-audit' ) );
			$blocks[] = self::list_block( $d['known_issues'] );
		}

		$blocks[] = self::h( __( 'Feedback and contact', 'neatve-access-audit' ) );
		$contact  = sprintf(
			/* translators: %s: email link. */
			__( 'If you run into an accessibility barrier on this site, please tell us. Email: %s', 'neatve-access-audit' ),
			'<a href="mailto:' . esc_attr( $d['email'] ) . '">' . esc_html( $d['email'] ) . '</a>'
		);
		if ( '' !== $d['phone'] ) {
			/* translators: %s: phone number. */
			$contact .= '<br>' . sprintf( esc_html__( 'Phone: %s', 'neatve-access-audit' ), esc_html( $d['phone'] ) );
		}
		$blocks[] = self::p( $contact, false );
		$blocks[] = self::p(
			/* translators: %s: number of business days. */
			sprintf( __( 'We aim to respond to accessibility feedback within %s business days.', 'neatve-access-audit' ), esc_html( $d['response'] ) )
		);

		$blocks[] = self::h( __( 'Technical approach', 'neatve-access-audit' ) );
		$blocks[] = self::p( __( 'This website relies on HTML, CSS and JavaScript, together with WordPress, to work with the assistive technologies installed on your computer.', 'neatve-access-audit' ) );

		$blocks[] = self::h( __( 'Assessment approach', 'neatve-access-audit' ) );
		switch ( isset( $d['assessment'] ) ? $d['assessment'] : 'self' ) {
			case 'external':
				$assessed = __( 'The accessibility of this website was evaluated by an external expert.', 'neatve-access-audit' );
				break;
			case 'both':
				$assessed = __( 'The accessibility of this website was evaluated through self-evaluation with automated checks and manual testing, and by an external expert.', 'neatve-access-audit' );
				break;
			default:
				$assessed = __( 'The accessibility of this website was evaluated through self-evaluation, with automated checks and manual testing.', 'neatve-access-audit' );
		}
		$blocks[] = self::p( $assessed );

		$blocks[] = self::p(
			/* translators: %s: date. */
			sprintf( __( 'This statement was last updated on %s.', 'neatve-access-audit' ), $date )
		);

		return implode( "\n\n", $blocks );
	}

	/**
	 * Paragraph block.
	 *
	 * @param string $text   Text (escaped already when $escape is false).
	 * @param bool   $escape Whether to escape.
	 * @return string
	 */
	private static function p( $text, $escape = false ) {
		$text = $escape ? esc_html( $text ) : wp_kses_post( $text );
		return "<!-- wp:paragraph -->\n<p>" . $text . "</p>\n<!-- /wp:paragraph -->";
	}

	/**
	 * List block from one item per line.
	 *
	 * @param string $text Lines.
	 * @return string
	 */
	private static function list_block( $text ) {
		$items = array_filter( array_map( 'trim', explode( "\n", (string) $text ) ) );
		$lis   = '';
		foreach ( $items as $item ) {
			$lis .= '<!-- wp:list-item --><li>' . esc_html( $item ) . '</li><!-- /wp:list-item -->';
		}
		return '<!-- wp:list --><ul class="wp-block-list">' . $lis . '</ul><!-- /wp:list -->';
	}

	/**
	 * H2 block.
	 *
	 * @param string $text Heading text.
	 * @return string
	 */
	private static function h( $text ) {
		return "<!-- wp:heading -->\n<h2 class=\"wp-block-heading\">" . esc_html( $text ) . "</h2>\n<!-- /wp:heading -->";
	}
}
