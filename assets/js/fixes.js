/**
 * Neatve Access Audit – opt-in front-end fixes.
 *
 * Small, reversible repairs for common theme problems. Each runs only when
 * it is switched on in Access Audit → Settings → Front-end fixes.
 *
 * @package NeatveAccessAudit
 */
( function ( doc, cfg ) {
	'use strict';

	if ( ! cfg || ! cfg.fixes ) {
		return;
	}
	var on = function ( k ) {
		return cfg.fixes.indexOf( k ) > -1;
	};

	if ( on( 'fix_focus' ) ) {
		doc.documentElement.classList.add( 'nvaa-fix-focus' );
	}

	if ( on( 'fix_zoom' ) ) {
		Array.prototype.forEach.call( doc.querySelectorAll( 'meta[name="viewport"]' ), function ( m ) {
			var c = ( m.getAttribute( 'content' ) || '' )
				.split( ',' )
				.map( function ( p ) {
					return p.trim();
				} )
				.filter( function ( p ) {
					return p && ! /^(user-scalable|maximum-scale)\s*=/i.test( p );
				} );
			m.setAttribute( 'content', c.join( ', ' ) );
		} );
	}

	function ready( fn ) {
		if ( doc.readyState === 'loading' ) {
			doc.addEventListener( 'DOMContentLoaded', fn );
		} else {
			fn();
		}
	}

	ready( function () {
		if ( on( 'fix_skip_link' ) ) {
			skipLink();
		}
		if ( on( 'fix_new_tab' ) ) {
			newTab( doc );
			if ( window.MutationObserver ) {
				var t = 0;
				new MutationObserver( function () {
					clearTimeout( t );
					t = setTimeout( function () {
						newTab( doc );
					}, 300 );
				} ).observe( doc.body, { childList: true, subtree: true } );
			}
		}
	} );

	function skipLink() {
		var first = Array.prototype.slice.call( doc.querySelectorAll( 'a[href], button, input, select, textarea' ), 0, 4 ).filter( function ( n ) {
			return ! n.closest( '#wpadminbar' );
		} );
		var exists = first.some( function ( n ) {
			var href = n.getAttribute( 'href' ) || '';
			return href.charAt( 0 ) === '#' && href.length > 1 && doc.getElementById( href.slice( 1 ) );
		} );
		if ( exists ) {
			return;
		}
		var target = doc.querySelector( 'main, [role="main"], #main, #content, #primary, .site-main, .wp-site-blocks > main' );
		if ( ! target ) {
			return;
		}
		if ( ! target.id ) {
			target.id = 'nvaa-main';
		}
		if ( ! target.hasAttribute( 'tabindex' ) ) {
			target.setAttribute( 'tabindex', '-1' );
		}
		var a = doc.createElement( 'a' );
		a.className = 'nvaa-skip-link';
		a.href = '#' + target.id;
		a.textContent = cfg.skip;
		doc.body.insertBefore( a, doc.body.firstChild );
	}

	function newTab( scope ) {
		var re = /new (tab|window)|yeni sekme|neuen tab|nueva pestaña|nouvel onglet/i;
		Array.prototype.forEach.call( scope.querySelectorAll( 'a[target="_blank"]:not([data-nvaa-nt])' ), function ( a ) {
			a.setAttribute( 'data-nvaa-nt', '1' );
			if ( a.closest( '#wpadminbar' ) || re.test( ( a.textContent || '' ) + ' ' + ( a.getAttribute( 'aria-label' ) || '' ) ) ) {
				return;
			}
			if ( a.getAttribute( 'aria-label' ) ) {
				a.setAttribute( 'aria-label', a.getAttribute( 'aria-label' ) + ' ' + cfg.newTab );
				return;
			}
			var s = doc.createElement( 'span' );
			s.className = 'nvaa-sr';
			s.textContent = ' ' + cfg.newTab;
			a.appendChild( s );
		} );
	}
} )( document, window.nvaaFixes );
