import "./globals.css";
import RegisterSW from "./RegisterSW";
import NetworkNotice from "./NetworkNotice";

export const metadata = {
  title: "freshDrip Wholesale · Order online",
  description: "Order freshDRIP purified drinking water, retail or wholesale, from Vilagio Trading Limited, Chingola. Collect or have it delivered, and track your orders.",
  robots: { index: false, follow: false },
  applicationName: "freshDrip",
  icons: {
    icon: [{ url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "freshDrip", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1a40",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,500;6..96,600&family=Jost:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <NetworkNotice />
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
