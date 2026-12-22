export default function Page() {
  return (
    <form action="/receipt">
      <input name="name" defaultValue="হোসেন স্বাস্থ্য কেন্দ্র" /> <input name="amount" defaultValue="1500" />{' '}
      <button type="submit">রসিদ</button>
    </form>
  );
}
