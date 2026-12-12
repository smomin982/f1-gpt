import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource-variable/archivo/index.css'
import './global.css'

export const metadata = {
    title: 'F1GPT',
    description: 'Compare Formula 1 drivers, check race times and explore championship results.'
}

const RootLayout = ({ children }: { children: React.ReactNode }) => {
    return (
        <html lang='en'>
            <body suppressHydrationWarning={true}>
                {children}
            </body>
        </html>
    )
}

export default RootLayout
