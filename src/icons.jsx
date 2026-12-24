import React from "react";
export function IconDefs() {
    return (<svg className="svg-defs" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></symbol>
      <symbol id="i-list" viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></symbol>
      <symbol id="i-map" viewBox="0 0 24 24"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6zM9 3v15M15 6v15"/></symbol>
      <symbol id="i-filter" viewBox="0 0 24 24"><path d="M4 7h16M7 12h10M10 17h4"/></symbol>
      <symbol id="i-sort" viewBox="0 0 24 24"><path d="M3 16l4 4 4-4M7 20V4M11 4h10M11 9h7M11 14h4"/></symbol>
      <symbol id="i-x" viewBox="0 0 24 24"><path d="m18 6-12 12M6 6l12 12"/></symbol>
      <symbol id="i-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></symbol>
      <symbol id="i-chevron-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
      <symbol id="i-pin" viewBox="0 0 24 24"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></symbol>
      <symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20.5 4.5 13.2C.4 9.1 3.2 3.9 7.6 4.1c1.7.1 3.2 1 4.4 2.4 1.2-1.4 2.7-2.3 4.4-2.4 4.4-.2 7.2 5 3.1 9.1L12 20.5Z"/></symbol>
      <symbol id="i-bag" viewBox="0 0 24 24"><path d="M5 8h14l1.5 12H3.5L5 8Z"/><path d="M8.5 9V6a3.5 3.5 0 0 1 7 0v3"/></symbol>
      <symbol id="i-review" viewBox="0 0 24 24"><path d="M20 11.5a8 8 0 0 1-8 8 9 9 0 0 1-3-.6L4 21l1.2-4.5a8 8 0 1 1 14.8-5Z"/><path d="m12 7 1.3 2.8 3.1.4-2.2 2.2.5 3.1-2.7-1.5-2.7 1.5.5-3.1-2.2-2.2 3.1-.4L12 7Z"/></symbol>
      <symbol id="i-navigation" viewBox="0 0 24 24"><path d="m3.6 10.1 16.8-6.5-6.5 16.8-3.2-7.9-7.1-2.4Z"/><path d="m10.7 12.5 9.7-8.9"/></symbol>
      <symbol id="i-apple-map" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="m3 15 7-5 5 2 6-5M10 10l-2-7m7 9 3 9M3 19l9-6"/></symbol>
      <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></symbol>
      <symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></symbol>
      <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
      <symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
      <symbol id="i-locate" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></symbol>
    </svg>);
}
export function Icon({ name }) {
    return (<svg className="icon" aria-hidden="true" focusable="false">
      <use href={`#i-${name}`}/>
    </svg>);
}
