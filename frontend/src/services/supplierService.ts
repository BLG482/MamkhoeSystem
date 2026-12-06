import axiosClient from '../api/axiosClient';

const supplierService = {
    // Gọi GET /api/suppliers
    getAllSuppliers: async () => {
        const response = await axiosClient.get('/suppliers');
        return response.data;
    },

    getActiveSuppliers: async () => {
        try {
            const response = await axiosClient.get('/suppliers/active');
            return response.data;
        } catch (err: any) {
            if (err?.response?.status === 400 || err?.response?.status === 404) {
                const response = await axiosClient.get('/suppliers');
                return response.data.filter((supplier: any) =>
                    !supplier.status || String(supplier.status).toLowerCase() === 'active'
                );
            }
            throw err;
        }
    },
    
    // Gọi POST /api/suppliers
    createSupplier: async (data: any) => {
        const response = await axiosClient.post('/suppliers', data);
        return response.data;
    },
    // Cập nhật nhà cung cấp
    updateSupplier: async (id: number, data: any) => {
        const response = await axiosClient.put(`/suppliers/${id}`, data);
        return response.data;
    },

    // Xóa nhà cung cấp
    deleteSupplier: async (id: number) => {
         const response = await axiosClient.delete(`/suppliers/${id}`);
         return response.data;
    },

    activateSupplier: async (id: number) => {
         const response = await axiosClient.put(`/suppliers/${id}/activate`);
         return response.data;
    }
};

export default supplierService;
