<?php
/**
 * Score history, used for the trend chart and email reports.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Keeps a short list of site-wide snapshots in one option.
 */
class NVAA_History {

	const OPTION = 'nvaa_history';

	/**
	 * All snapshots, oldest first.
	 *
	 * @return array<int,array{t:int,score:int|null,error:int,warning:int,notice:int,scanned:int}>
	 */
	public static function all() {
		$list = get_option( self::OPTION, array() );
		return is_array( $list ) ? array_values( $list ) : array();
	}

	/**
	 * Most recent snapshot, or null.
	 *
	 * @return array|null
	 */
	public static function latest() {
		$all = self::all();
		return $all ? end( $all ) : null;
	}

	/**
	 * Record the current summary. Several snapshots on the same day are
	 * merged into one so the chart shows one point per day.
	 *
	 * @param array|null $summary Summary from NVAA_Store::summary(); built when null.
	 * @return array The snapshot.
	 */
	public static function record( $summary = null ) {
		if ( null === $summary ) {
			$summary = NVAA_Store::summary();
		}
		$snap = array(
			't'       => time(),
			'score'   => null === $summary['score'] ? null : (int) $summary['score'],
			'error'   => (int) $summary['counts']['error'],
			'warning' => (int) $summary['counts']['warning'],
			'notice'  => (int) $summary['counts']['notice'],
			'scanned' => (int) $summary['scanned'],
		);

		$list = self::all();
		$last = $list ? end( $list ) : null;
		if ( $last && wp_date( 'Y-m-d', $last['t'] ) === wp_date( 'Y-m-d', $snap['t'] ) ) {
			array_pop( $list );
		}
		$list[] = $snap;

		$max  = (int) NVAA_Settings::get()['history_size'];
		$list = array_slice( $list, -1 * max( 5, $max ) );

		update_option( self::OPTION, $list, false );
		return $snap;
	}

	/**
	 * Remove all history.
	 */
	public static function clear() {
		delete_option( self::OPTION );
	}
}
