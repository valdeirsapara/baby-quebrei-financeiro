registerController('IndexController', (Vue) => {
    const { ref } = Vue;

    const message = ref('Projeto com Django + Vue3');

    const count = ref(0);

    function increment() {
        count.value++;
    }
    return {message, count, increment};
})