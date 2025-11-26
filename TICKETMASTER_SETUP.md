# Ticketmaster API Setup Guide

To enable concert search functionality, you need a free Ticketmaster Discovery API key.

## Step 1: Register for a Ticketmaster Developer Account

1. Go to https://developer.ticketmaster.com/
2. Click **"Sign Up"** in the top right corner
3. Fill in your details:
   - Name
   - Email address
   - Password
4. Check your email and verify your account

## Step 2: Create an App and Get Your API Key

1. Log in to https://developer.ticketmaster.com/
2. Click on your name in the top right corner
3. Select **"My Apps"** from the dropdown menu
4. Click **"Create New App"** button
5. Fill in the application form:
   - **App Name**: `Spotify Playlist Cleaner` (or any name you prefer)
   - **App Description**: `Personal playlist cleaning and concert discovery tool`
   - **Website URL**: (optional) Your website or leave blank
6. Click **"Save"**
7. Your **API Key** will be displayed on the app details page
8. Copy the API key - it looks like: `aBcDeFgHiJkLmNoPqRsTuVwXyZ123456`

## Step 3: Add the API Key to Your App

1. In the Manus project dashboard, go to **Settings** → **Secrets**
2. Click **"Add Secret"** or **"Edit"** if `TICKETMASTER_API_KEY` already exists
3. Set the key name to: `TICKETMASTER_API_KEY`
4. Paste your API key as the value
5. Click **"Save"**
6. Restart the development server (or it will restart automatically)

## API Limits

The free Ticketmaster Discovery API tier includes:

- **5,000 API calls per day** - More than enough for personal use
- **5 requests per second** - Rate limiting to prevent abuse
- **Access to 230K+ events** worldwide

## What Concert Search Does

When enabled, the app will:

1. Extract the top 50 most frequent artists from your cleaned playlist
2. Search Ticketmaster for upcoming concerts by those artists
3. Filter concerts by your selected country
4. Display concert information including:
   - Event name and date
   - Venue name and city
   - Link to buy tickets on Ticketmaster

## Troubleshooting

### "No concerts found"
- Make sure your API key is correctly entered in Settings → Secrets
- Verify the API key is active in your Ticketmaster developer account
- Check that artists in your playlist have upcoming tour dates
- Try a different country filter

### "Concert search failed"
- Check that you haven't exceeded the 5,000 calls/day limit
- Verify your API key hasn't expired
- Check the server logs for specific error messages

### "Invalid API key" error
- Double-check you copied the entire API key
- Make sure there are no extra spaces before/after the key
- Verify the key is from the "API Key" field, not "Consumer Key" or "Secret"

## Need Help?

- Ticketmaster API Documentation: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/
- Ticketmaster Developer Support: https://developer.ticketmaster.com/support/
