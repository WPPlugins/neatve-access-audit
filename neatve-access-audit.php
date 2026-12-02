<?php
/**
 * Plugin Name:       Neatve Access Audit
 * Description:       Find and fix accessibility (WCAG 2.2) problems: scan your content, check any live page with the on-page inspector and vision simulator, scan theme templates, fix alt text in bulk, switch on safe front-end fixes, polish how pages look in search and social feeds, schedule email reports and publish an accessibility statement.
 * Version:           2.2.5
 * Requires at least: 6.5
 * Requires PHP:      7.4
 * Author:            Neatve
 * Author URI:        https://neatve.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       neatve-access-audit
 * Domain Path:       /languages
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

define( 'NVAA_VERSION', '2.2.5' );
define( 'NVAA_FILE', __FILE__ );
define( 'NVAA_DIR', plugin_dir_path( __FILE__ ) );
define( 'NVAA_URL', plugin_dir_url( __FILE__ ) );

require_once NVAA_DIR . 'includes/class-nvaa-contrast.php';
require_once NVAA_DIR . 'includes/class-nvaa-rules.php';
require_once NVAA_DIR . 'includes/class-nvaa-scanner.php';
require_once NVAA_DIR . 'includes/class-nvaa-settings.php';
require_once NVAA_DIR . 'includes/class-nvaa-store.php';
require_once NVAA_DIR . 'includes/class-nvaa-history.php';
require_once NVAA_DIR . 'includes/class-nvaa-statement.php';
require_once NVAA_DIR . 'includes/class-nvaa-cron.php';
require_once NVAA_DIR . 'includes/class-nvaa-rest.php';
require_once NVAA_DIR . 'includes/class-nvaa-admin.php';
require_once NVAA_DIR . 'includes/class-nvaa-frontend.php';
require_once NVAA_DIR . 'includes/class-nvaa-seo.php';
require_once NVAA_DIR . 'includes/class-nvaa-plugin.php';

register_activation_hook( __FILE__, array( 'NVAA_Plugin', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'NVAA_Plugin', 'deactivate' ) );

add_action( 'plugins_loaded', array( 'NVAA_Plugin', 'instance' ) );
