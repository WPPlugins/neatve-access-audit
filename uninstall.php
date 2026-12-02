<?php
/**
 * Remove everything the plugin stored when it is deleted.
 *
 * @package NeatveAccessAudit
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

global $wpdb;

foreach ( array( 'nvaa_settings', 'nvaa_statement', 'nvaa_last_full_scan', 'nvaa_history', 'nvaa_cron_state', 'nvaa_db_version' ) as $nvaa_option ) {
	delete_option( $nvaa_option );
}

delete_transient( 'nvaa_widget_summary' );
wp_clear_scheduled_hook( 'nvaa_scheduled_scan' );
wp_clear_scheduled_hook( 'nvaa_scheduled_batch' );

// phpcs:ignore WordPress.DB.DirectDatabaseQuery
$wpdb->query(
	"DELETE FROM {$wpdb->postmeta} WHERE meta_key IN ('_nvaa_issues','_nvaa_counts','_nvaa_score','_nvaa_scanned','_nvaa_ignored','_nvaa_decorative','_nvaa_seo_title','_nvaa_seo_description','_nvaa_seo_noindex')"
);
