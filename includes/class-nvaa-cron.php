<?php
/**
 * Scheduled background scans and email reports.
 *
 * @package NeatveAccessAudit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Runs a full scan on WP-Cron in small batches, then records history and
 * optionally emails a report.
 */
class NVAA_Cron {

	const HOOK_START = 'nvaa_scheduled_scan';
	const HOOK_BATCH = 'nvaa_scheduled_batch';
	const STATE      = 'nvaa_cron_state';
	const BATCH_SIZE = 25;

	/**
	 * Register hooks.
	 */
	public static function init() {
		add_action( self::HOOK_START, array( __CLASS__, 'start' ) );
		add_action( self::HOOK_BATCH, array( __CLASS__, 'batch' ) );
		add_action( 'nvaa_settings_saved', array( __CLASS__, 'reschedule' ) );
	}

	/**
	 * Match the recurring event to the schedule setting.
	 */
	public static function reschedule() {
		$want = NVAA_Settings::get()['schedule'];
		$next = wp_next_scheduled( self::HOOK_START );
		$have = $next ? wp_get_schedule( self::HOOK_START ) : 'off';

		if ( $have === $want ) {
			return;
		}
		wp_clear_scheduled_hook( self::HOOK_START );
		if ( 'off' !== $want ) {
			// First run tonight at 03:00 site time, when traffic is low.
			$first = ( new DateTimeImmutable( 'tomorrow 03:00', wp_timezone() ) )->getTimestamp();
			wp_schedule_event( max( time() + 60, $first ), $want, self::HOOK_START );
		}
	}

	/**
	 * Remove all events (deactivation).
	 */
	public static function unschedule() {
		wp_clear_scheduled_hook( self::HOOK_START );
		wp_clear_scheduled_hook( self::HOOK_BATCH );
		delete_option( self::STATE );
	}

	/**
	 * Begin a scheduled scan.
	 */
	public static function start() {
		update_option(
			self::STATE,
			array(
				'offset'  => 0,
				'started' => time(),
			),
			false
		);
		if ( ! wp_next_scheduled( self::HOOK_BATCH ) ) {
			wp_schedule_single_event( time(), self::HOOK_BATCH );
		}
	}

	/**
	 * Current background scan, or null.
	 *
	 * @return array|null
	 */
	public static function state() {
		$state = get_option( self::STATE );
		return is_array( $state ) ? $state : null;
	}

	/**
	 * Scan one batch and queue the next.
	 */
	public static function batch() {
		$state = self::state();
		if ( ! $state ) {
			return;
		}
		$batch = NVAA_Store::scannable_ids( (int) $state['offset'], self::BATCH_SIZE );
		foreach ( $batch['ids'] as $id ) {
			NVAA_Store::scan_post( $id );
		}
		$state['offset'] += count( $batch['ids'] );

		if ( empty( $batch['ids'] ) || $state['offset'] >= $batch['total'] ) {
			delete_option( self::STATE );
			self::finish();
			return;
		}

		update_option( self::STATE, $state, false );
		wp_schedule_single_event( time() + 20, self::HOOK_BATCH );
	}

	/**
	 * After a full scan: history and email.
	 */
	public static function finish() {
		update_option( NVAA_Store::OPTION_LAST, time(), false );
		$previous = NVAA_History::latest();
		$summary  = NVAA_Store::summary();
		$snap     = NVAA_History::record( $summary );
		self::maybe_email( $summary, $snap, $previous );
	}

	/**
	 * Send the email report when enabled.
	 *
	 * @param array      $summary  Summary.
	 * @param array      $snap     New snapshot.
	 * @param array|null $previous Previous snapshot.
	 * @return bool Whether an email was sent.
	 */
	public static function maybe_email( array $summary, array $snap, $previous ) {
		$s = NVAA_Settings::get();
		if ( ! $s['email_report'] ) {
			return false;
		}
		if ( $s['email_only_changes'] && $previous && $previous['score'] === $snap['score'] && $previous['error'] === $snap['error'] && $previous['warning'] === $snap['warning'] ) {
			return false;
		}
		$to = '' !== $s['email_to'] ? $s['email_to'] : get_option( 'admin_email' );
		return self::send_report( $to, $summary, $previous );
	}

	/**
	 * Build and send the HTML report.
	 *
	 * @param string     $to       Recipients, comma separated.
	 * @param array      $summary  Summary.
	 * @param array|null $previous Previous snapshot for the change line.
	 * @return bool
	 */
	public static function send_report( $to, array $summary, $previous = null ) {
		$site  = wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
		$score = null === $summary['score'] ? '–' : (string) $summary['score'];
		/* translators: 1: site name, 2: score. */
		$subject = sprintf( __( '[%1$s] Accessibility report: score %2$s', 'neatve-access-audit' ), $site, $score );

		$change = '';
		if ( $previous && null !== $previous['score'] && null !== $summary['score'] ) {
			$diff = (int) $summary['score'] - (int) $previous['score'];
			if ( $diff > 0 ) {
				/* translators: %d: points. */
				$change = sprintf( __( 'Up %d points since the last report.', 'neatve-access-audit' ), $diff );
			} elseif ( $diff < 0 ) {
				/* translators: %d: points. */
				$change = sprintf( __( 'Down %d points since the last report.', 'neatve-access-audit' ), abs( $diff ) );
			} else {
				$change = __( 'No change since the last report.', 'neatve-access-audit' );
			}
		}

		$rules = NVAA_Rules::all();
		$top   = '';
		foreach ( array_slice( $summary['by_rule'], 0, 5, true ) as $rule => $n ) {
			if ( isset( $rules[ $rule ] ) ) {
				$top .= '<li>' . esc_html( $rules[ $rule ]['title'] ) . ' <strong>(' . (int) $n . ')</strong></li>';
			}
		}

		$url  = admin_url( 'admin.php?page=' . NVAA_Admin::SLUG );
		$body = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1e1e1e;max-width:560px">'
			. '<h1 style="font-size:20px">' . esc_html__( 'Accessibility report', 'neatve-access-audit' ) . ' – ' . esc_html( $site ) . '</h1>'
			. '<p style="font-size:40px;font-weight:700;margin:8px 0">' . esc_html( $score ) . '<span style="font-size:16px;color:#50575e"> / 100</span></p>'
			. ( '' !== $change ? '<p>' . esc_html( $change ) . '</p>' : '' )
			. '<table role="presentation" style="border-collapse:collapse;margin:16px 0"><tr>'
			. '<td style="padding:8px 16px 8px 0"><strong style="color:#8a2424">' . (int) $summary['counts']['error'] . '</strong> ' . esc_html__( 'errors', 'neatve-access-audit' ) . '</td>'
			. '<td style="padding:8px 16px 8px 0"><strong style="color:#6e4a00">' . (int) $summary['counts']['warning'] . '</strong> ' . esc_html__( 'warnings', 'neatve-access-audit' ) . '</td>'
			. '<td style="padding:8px 0"><strong style="color:#0a4b78">' . (int) $summary['counts']['notice'] . '</strong> ' . esc_html__( 'notices', 'neatve-access-audit' ) . '</td>'
			. '</tr></table>'
			/* translators: 1: pages without problems, 2: pages checked. */
			. '<p>' . esc_html( sprintf( __( '%1$d of %2$d pages have no problems.', 'neatve-access-audit' ), $summary['clean'], $summary['scanned'] ) ) . '</p>'
			. ( '' !== $top ? '<h2 style="font-size:16px">' . esc_html__( 'Most common problems', 'neatve-access-audit' ) . '</h2><ul>' . $top . '</ul>' : '' )
			. '<p><a href="' . esc_url( $url ) . '" style="display:inline-block;background:#2271b1;color:#fff;padding:10px 16px;border-radius:4px;text-decoration:none">' . esc_html__( 'Open the full report', 'neatve-access-audit' ) . '</a></p>'
			. '<p style="color:#50575e;font-size:12px">' . esc_html__( 'You get this email because scheduled accessibility reports are turned on in Access Audit → Settings.', 'neatve-access-audit' ) . '</p>'
			. '</div>';

		/**
		 * Filter the report email before it is sent.
		 *
		 * @param array $mail    to, subject, body.
		 * @param array $summary Summary.
		 */
		$mail = apply_filters(
			'nvaa_report_email',
			array(
				'to'      => $to,
				'subject' => $subject,
				'body'    => $body,
			),
			$summary
		);

		return wp_mail( $mail['to'], $mail['subject'], $mail['body'], array( 'Content-Type: text/html; charset=UTF-8' ) );
	}
}
