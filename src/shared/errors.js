// 第10章 10.2: ESMファイルは自動的に strict モードで実行される
// 第4章 4.8, 4.10: 標準 Error クラスの継承と super() による親クラス初期化

/**
 * OrderPulse におけるすべての業務・システム例外の基底クラス
 */
export class OrderPulseError extends Error {
  constructor(message, { code = 'ERR_INTERNAL', cause } = {}) {
    // 第2章 2.2: ASI（自動セミコロン挿入）の誤作動を防ぐため、括弧の直後に改行しない
    // ES2022標準の Error.cause オプションにより、元のエラー（根本原因）を連鎖保持する
    super(message, cause !== undefined ? { cause } : undefined);

    // サブクラスから new された場合でも、インスタンス自身のクラス名（'ValidationError' 等）が入る
    this.name = this.constructor.name;
    this.code = code;
  }
}

/**
 * 入力値・設定値・フォーマット検証の失敗を表すエラー（リトライ不要なデータ/設定起因エラー）
 */
export class ValidationError extends OrderPulseError {
  constructor(message, { field = undefined, cause } = {}) {
    super(message, { code: 'ERR_VALIDATION', cause });
    this.field = field;
  }
}

/**
 * 外部販売チャネル（Web / POS / アプリ等）からのデータ同期・タイムアウト失敗を表すエラー
 */
export class ChannelSyncError extends OrderPulseError {
  constructor(message, { channelId = undefined, cause } = {}) {
    super(message, { code: 'ERR_SYNC', cause });
    this.channelId = channelId;
  }
}

/**
 * Proxy ガードによる確定済み注文への不正変更・監査ルール違反を表すエラー
 */
export class AuditViolationError extends OrderPulseError {
  constructor(message, { property = undefined, cause } = {}) {
    super(message, { code: 'ERR_AUDIT', cause });
    this.property = property;
  }
}

/**
 * 第3章 3.16, 3.17: 例外の再送出と finally 節による確実なリソース解放ヘルパー
 *
 * @template T, R
 * @param {() => T} acquire リソースを獲得する関数
 * @param {(resource: T) => R} task 獲得したリソースを使って処理を行う関数
 * @param {(resource: T) => void} release リソースを解放するクリーンアップ関数
 * @returns {R}
 */
export const withResource = (acquire, task, release) => {
  // 第3章 3.9: 引数が関数であることを実行時に防御チェック
  if (
    typeof acquire !== 'function' ||
    typeof task !== 'function' ||
    typeof release !== 'function'
  ) {
    throw new ValidationError(
      'acquire, task, and release must all be functions',
      {
        field: 'withResource',
      }
    );
  }

  const resource = acquire();
  try {
    return task(resource);
  } catch (error) {
    // すでに業務エラーとして分類済みの場合は、そのまま上位へ再送出する（第3章 3.16）
    if (error instanceof OrderPulseError) {
      throw error;
    }
    // 想定外の低レベルエラーは、元の error を cause に保持したまま業務基底エラーへラップして再送出
    throw new OrderPulseError('Unexpected failure while using resource', {
      cause: error,
    });
  } finally {
    // 正常終了(return)・例外送出(throw)のどちらの経路を通っても、必ず1回だけ実行される
    // 第3章 3.17 注意: finally ブロック内には決して return を書かない
    release(resource);
  }
};
