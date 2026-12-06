const paths = {
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8',
    muted: 'm3 3 18 18M9 9v3a3 3 0 0 0 5 2M15 9V6a3 3 0 0 0-5-2M5 11v1a7 7 0 0 0 12 5M19 11v1M12 19v3M8 22h8',
    wave: 'M4 9v6M8 5v14M12 2v20M16 5v14M20 9v6',
    spark: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z',
    retry: 'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 13 2M18 18A8 8 0 0 1 5 16',
    end: 'M7 7h10v10H7z',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    check: 'm5 12 4 4L19 6',
    close: 'm6 6 12 12M6 18 18 6',
    transcript: 'M5 3h14v18H5zM8 7h8M8 11h8M8 15h5',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    clock: 'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    headphones: 'M4 14v-2a8 8 0 0 1 16 0v2M4 12h3v8H4zM17 12h3v8h-3z',
    warning: 'm12 3 10 18H2L12 3ZM12 9v5M12 17v1',
    chevron: 'm6 9 6 6 6-6',
}

export default function Icon({ name, size = 20, ...props }) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}><path d={paths[name] || paths.spark} /></svg>
}
