/** 让用例先等到模拟请求到达，再决定何时返回响应。 */
export function createRequestGate() {
  const received = Promise.withResolvers<void>()
  const response = Promise.withResolvers<void>()
  return {
    received: received.promise,
    release: response.resolve,
    wait() {
      received.resolve()
      return response.promise
    }
  }
}
