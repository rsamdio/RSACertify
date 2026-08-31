/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**"
      }
    ]
  },
  async rewrites() {
    return [
      {
        source: '/api/webhooks/activities/:slug',
        destination: 'https://asia-southeast1-rsacertify.cloudfunctions.net/activityWebhook?slug=:slug',
      },
    ]
  },
};

export default nextConfig;
