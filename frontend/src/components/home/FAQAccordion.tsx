export function FAQAccordion() {
    return <section className="faqs">
        <h2>Common questions</h2>
        <div>
            <details><summary>What can a fruit scan tell me?</summary>
                <p>FruiQ looks for visible signs of freshness or spoilage. A photo cannot confirm food safety or detect chemical contamination.</p></details>
            <details><summary>Where is my fridge saved?</summary>
                <p>Your fridge, shopping list, savings and favourite recipes stay in this browser. Clearing site data removes them.</p></details>
            <details><summary>How does the weather report work?</summary>
                <p>GeoJS estimates your city from your IP address. FruiQ looks up the city with OpenWeather and checks three-hour forecasts for rain. Select the city to change it. Outdoor weather does not change your fridge dates.</p></details>
            <details><summary>Can I scan a grocery receipt?</summary>
                <p>Open My Fridge and select Scan receipt. Choose a clear photo of an English receipt, review the names and quantities and save the items you want.</p></details>
        </div>
    </section>
}
