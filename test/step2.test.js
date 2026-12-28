import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OrderPulseError,
  ValidationError,
  ChannelSyncError,
  AuditViolationError,
  withResource,
} from '../src/shared/errors.js';

describe('Step 2: Error Hierarchy & withResource Lifecycle', () => {
  it('各カスタムエラーが適切な継承関係・name・code・固有プロパティを持つこと', () => {
    const valErr = new ValidationError(
      '数量は1以上の整数である必要があります',
      {
        field: 'quantity',
      }
    );
    assert.equal(valErr instanceof Error, true);
    assert.equal(valErr instanceof OrderPulseError, true);
    assert.equal(valErr instanceof ValidationError, true);
    assert.equal(valErr.name, 'ValidationError');
    assert.equal(valErr.code, 'ERR_VALIDATION');
    assert.equal(valErr.field, 'quantity');

    const syncErr = new ChannelSyncError(
      'POS端末との通信がタイムアウトしました',
      {
        channelId: 'POS-TOKYO-01',
      }
    );
    assert.equal(syncErr instanceof OrderPulseError, true);
    assert.equal(syncErr.name, 'ChannelSyncError');
    assert.equal(syncErr.code, 'ERR_SYNC');
    assert.equal(syncErr.channelId, 'POS-TOKYO-01');

    const auditErr = new AuditViolationError(
      '確定済み注文の単価は変更できません',
      {
        property: 'unitPriceMinor',
      }
    );
    assert.equal(auditErr instanceof OrderPulseError, true);
    assert.equal(auditErr.name, 'AuditViolationError');
    assert.equal(auditErr.code, 'ERR_AUDIT');
    assert.equal(auditErr.property, 'unitPriceMinor');
  });

  it('cause オプションで元の例外（根本原因）が連鎖保持されること', () => {
    const rootCause = new TypeError('Cannot read properties of undefined');
    const wrapped = new ChannelSyncError('チャネルデータの解析に失敗しました', {
      channelId: 'WEB-01',
      cause: rootCause,
    });

    assert.equal(wrapped.cause, rootCause);
  });

  it('withResource が正常完了時に戻り値を返し、finally で確実にリソースを解放すること', () => {
    const lifecycleLog = [];

    const result = withResource(
      () => {
        lifecycleLog.push('acquire');
        return { id: 'stream-100' };
      },
      res => {
        lifecycleLog.push(`task:${res.id}`);
        return 42;
      },
      res => {
        lifecycleLog.push(`release:${res.id}`);
      }
    );

    assert.equal(result, 42);
    assert.deepEqual(lifecycleLog, [
      'acquire',
      'task:stream-100',
      'release:stream-100',
    ]);
  });

  it('withResource が業務エラー発生時もリソースを解放したうえで元のエラーを再送出すること', () => {
    let released = false;

    assert.throws(
      () =>
        withResource(
          () => ({ id: 'stream-200' }),
          () => {
            throw new ValidationError('不正なSKU形式です', { field: 'sku' });
          },
          () => {
            released = true;
          }
        ),
      err => err instanceof ValidationError && err.field === 'sku'
    );

    assert.equal(released, true);
  });

  it('withResource が想定外の標準エラーを OrderPulseError でラップし、かつリソースを解放すること', () => {
    let released = false;
    const rawError = new RangeError('Buffer offset out of bounds');

    assert.throws(
      () =>
        withResource(
          () => ({ id: 'stream-300' }),
          () => {
            throw rawError;
          },
          () => {
            released = true;
          }
        ),
      err =>
        err instanceof OrderPulseError &&
        !(err instanceof ValidationError) &&
        err.code === 'ERR_INTERNAL' &&
        err.cause === rawError
    );

    assert.equal(released, true);
  });

  it('withResource に非関数を渡した場合は ValidationError を送出すること', () => {
    assert.throws(
      () =>
        withResource(
          null,
          () => {},
          () => {}
        ),
      err => err instanceof ValidationError && err.field === 'withResource'
    );
  });
});
