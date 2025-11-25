import { describe, expect, it } from "vitest";

/**
 * Test Spotify API credentials
 * Validates that the provided Client ID and Secret are correct
 */
describe("Spotify API Credentials", () => {
  it("should have valid Spotify credentials", async () => {
    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    
    expect(clientId).toBeDefined();
    expect(clientSecret).toBeDefined();
    expect(clientId).not.toBe("");
    expect(clientSecret).not.toBe("");
    
    // Test credentials by making a request to Spotify API
    // Using Client Credentials flow to verify the credentials work
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials'
      })
    });
    
    expect(response.ok).toBe(true);
    
    const data = await response.json();
    expect(data.access_token).toBeDefined();
    expect(data.token_type).toBe('Bearer');
    
    console.log('✓ Spotify credentials are valid');
  });
});
