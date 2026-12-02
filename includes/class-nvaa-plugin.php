<?php
/**
 * Bootstrap.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Main plugin object.
 */
final class NVAA_Plugin {

	const DB_VERSION_OPTION = 'nvaa_db_version';

	/**
	 * Singleton.
	 *
	 * @var NVAA_Plugin|null
	 */
	private static $instance = null;

	/**
	 * Get the instance.
	 *
	 * @return NVAA_Plugin
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Wire hooks.
	 */
	private function __construct() {
		add_action( 'init', array( $this, 'maybe_upgrade' ), 20 );
		add_action( 'rest_api_init', array( 'NVAA_REST', 'register' ) );
		add_action( 'wp_after_insert_post', array( $this, 'scan_on_save' ), 20, 2 );
		add_action( 'add_attachment', array( $this, 'forget_media_cache' ) );
		add_action(
			'nvaa_settings_saved',
			static function () {
				delete_transient( 'nvaa_widget_summary' );
			}
		);
		NVAA_Cron::init();
		NVAA_Admin::init();
		NVAA_Frontend::init();
		NVAA_SEO::init();
	}

	/**
	 * One-time upgrade steps between versions.
	 */
	public function maybe_upgrade() {
		$stored = get_option( self::DB_VERSION_OPTION, '1.0.0' );
		if ( version_compare( $stored, NVAA_VERSION, '>=' ) ) {
			return;
		}
		// 2.0: results now carry fingerprints and counts exclude ignored
		// issues. Old results stay readable; the first scan refreshes them.
		NVAA_Cron::reschedule();
		update_option( self::DB_VERSION_OPTION, NVAA_VERSION, false );
	}

	/**
	 * Rescan a post whenever it is saved.
	 *
	 * @param int     $post_id Post id.
	 * @param WP_Post $post    Post.
	 */
	public function scan_on_save( $post_id, $post ) {
		if ( ! NVAA_Settings::get()['scan_on_save'] ) {
			return;
		}
		if ( wp_is_post_revision( $post_id ) || wp_is_post_autosave( $post_id ) || ! $post instanceof WP_Post ) {
			return;
		}
		if ( ! NVAA_Store::is_scannable( $post ) ) {
			if ( 'trash' === $post->post_status ) {
				NVAA_Store::clear( $post_id );
			}
			return;
		}
		NVAA_Store::scan_post( $post );
	}

	/**
	 * Placeholder for media changes; kept so extensions can hook in.
	 *
	 * @param int $attachment_id Attachment id.
	 */
	public function forget_media_cache( $attachment_id ) {
		/**
		 * Fires when a new image may need alt text.
		 *
		 * @param int $attachment_id Attachment id.
		 */
		do_action( 'nvaa_media_added', $attachment_id );
	}

	/**
	 * Activation: store default settings once.
	 */
	public static function activate() {
		if ( false === get_option( NVAA_Settings::OPTION ) ) {
			add_option( NVAA_Settings::OPTION, NVAA_Settings::defaults(), '', false );
		}
		NVAA_Cron::reschedule();
	}

	/**
	 * Deactivation: stop background work.
	 */
	public static function deactivate() {
		NVAA_Cron::unschedule();
	}
}
