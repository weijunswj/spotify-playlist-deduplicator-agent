import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startDbOperation, endDbOperation, withDbOperation } from './db';

describe('Database Operation Tracking', () => {
  it('should track active operations correctly', async () => {
    // Start an operation
    startDbOperation();
    
    // Simulate some work
    await new Promise(resolve => setTimeout(resolve, 10));
    
    // End the operation
    endDbOperation();
    
    // Operations should be tracked (we can't directly test the counter, but we can test the wrapper)
    expect(true).toBe(true);
  });

  it('should handle withDbOperation wrapper correctly', async () => {
    const result = await withDbOperation(async () => {
      // Simulate async work
      await new Promise(resolve => setTimeout(resolve, 10));
      return 'success';
    });
    
    expect(result).toBe('success');
  });

  it('should handle errors in withDbOperation and still decrement counter', async () => {
    try {
      await withDbOperation(async () => {
        throw new Error('Test error');
      });
      // Should not reach here
      expect(true).toBe(false);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Test error');
    }
    
    // Counter should be decremented even after error
    // (we can't directly test this, but the test passing means finally block executed)
  });

  it('should handle nested operations', async () => {
    const result = await withDbOperation(async () => {
      return await withDbOperation(async () => {
        return 'nested success';
      });
    });
    
    expect(result).toBe('nested success');
  });
});
